//! The desktop mascot overlay: a small transparent, frameless, always-on-top,
//! non-focusable window. Rust decides *whether* and *where* the mascot appears;
//! the overlay webview decides *how* (animation, speech bubble, queueing).
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use chrono::{Local, NaiveDate};
use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

use crate::core::events::{MASCOT_APPEAR, MASCOT_HIDE, MASCOT_LAYOUT};
use crate::core::time::{in_time_range, parse_time};
use crate::features::reminders::model::{Alert, AlertSource};
use crate::features::settings::model::MascotSettings;
use crate::features::settings::repo as settings_repo;
use crate::platform::fullscreen;
use crate::state::AppState;

pub const LABEL: &str = "mascot";

/// The overlay window (and its browser processes) is released this long after a visit.
const IDLE_RELEASE: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AppearanceKind {
    Scheduled,
    Random,
    Celebration,
    Preview,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Appearance {
    pub id: String,
    pub kind: AppearanceKind,
    /// Mascot to show; `None` uses the active mascot.
    pub mascot_id: Option<String>,
    /// Mascot event key (e.g. `routineDue`) mapped to an animation by the mascot.
    pub event: String,
    pub message: String,
    pub alert: Option<Alert>,
    pub duration_ms: u64,
    /// Corner the overlay is anchored to for this visit (resolved from settings).
    pub corner: String,
}

impl Appearance {
    pub fn new(event: &str, message: String, alert: Option<Alert>) -> Self {
        Self {
            id: crate::core::validate::new_id(),
            kind: AppearanceKind::Preview,
            mascot_id: None,
            event: event.into(),
            message,
            alert,
            duration_ms: 12_000,
            corner: String::new(),
        }
    }
    pub fn kind(mut self, kind: AppearanceKind) -> Self {
        self.kind = kind;
        self
    }
    pub fn with_mascot(mut self, id: Option<String>) -> Self {
        self.mascot_id = id;
        self
    }
}

#[derive(Debug, Clone, Copy, Deserialize, Default)]
pub struct HitRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Default)]
struct RandomBook {
    day: Option<NaiveDate>,
    count: u32,
    cooldown_until: Option<Instant>,
}

pub struct OverlayState {
    ready: AtomicBool,
    visible: AtomicBool,
    creating: AtomicBool,
    /// Bumped on every show/hide so a pending idle-release can tell it is stale.
    generation: std::sync::atomic::AtomicU64,
    poller_running: AtomicBool,
    pending: Mutex<Vec<Appearance>>,
    last_shown: Mutex<Option<Instant>>,
    paused_until: Mutex<Option<Instant>>,
    random: Mutex<RandomBook>,
    /// Interactive regions in *physical* pixels relative to the window's top-left.
    hit_regions: Mutex<Vec<HitRect>>,
    /// Physical size requested by the overlay page.
    size: Mutex<(f64, f64)>,
    /// Corner used for the current visit (stable while visible, even in random mode).
    corner: Mutex<String>,
}

impl Default for OverlayState {
    fn default() -> Self {
        Self {
            ready: AtomicBool::new(false),
            visible: AtomicBool::new(false),
            creating: AtomicBool::new(false),
            generation: std::sync::atomic::AtomicU64::new(0),
            poller_running: AtomicBool::new(false),
            pending: Mutex::new(Vec::new()),
            last_shown: Mutex::new(None),
            paused_until: Mutex::new(None),
            random: Mutex::new(RandomBook::default()),
            hit_regions: Mutex::new(Vec::new()),
            size: Mutex::new((300.0, 320.0)),
            corner: Mutex::new("bottom-right".into()),
        }
    }
}

impl OverlayState {
    pub fn minutes_since_last(&self) -> Option<u64> {
        self.last_shown.lock().ok()?.map(|t| t.elapsed().as_secs() / 60)
    }
    pub fn is_paused(&self) -> bool {
        self.paused_until.lock().ok().and_then(|p| *p).is_some_and(|t| Instant::now() < t)
    }
    pub fn pause_for(&self, minutes: u64) {
        if let Ok(mut p) = self.paused_until.lock() {
            *p = (minutes > 0).then(|| Instant::now() + Duration::from_secs(minutes * 60));
        }
    }
    pub fn is_visible(&self) -> bool {
        self.visible.load(Ordering::SeqCst)
    }
    /// Random-appearance bookkeeping: returns the count for today.
    pub fn random_count_today(&self) -> u32 {
        let today = Local::now().date_naive();
        let mut b = self.random.lock().unwrap_or_else(|e| e.into_inner());
        if b.day != Some(today) {
            b.day = Some(today);
            b.count = 0;
        }
        b.count
    }
    pub fn random_cooling_down(&self) -> bool {
        self.random.lock().ok().and_then(|b| b.cooldown_until).is_some_and(|t| Instant::now() < t)
    }
    fn record_random(&self) {
        let _ = self.random_count_today();
        if let Ok(mut b) = self.random.lock() {
            b.count += 1;
        }
    }
    pub fn start_random_cooldown(&self, minutes: u32) {
        if let Ok(mut b) = self.random.lock() {
            b.cooldown_until = Some(Instant::now() + Duration::from_secs(u64::from(minutes) * 60));
        }
    }
}

const CORNERS: [&str; 4] = ["bottom-right", "bottom-left", "top-right", "top-left"];

fn resolve_corner(m: &MascotSettings) -> String {
    if m.position == "random" {
        CORNERS[fastrand::usize(..CORNERS.len())].to_string()
    } else {
        m.position.clone()
    }
}

fn current_corner(app: &AppHandle) -> String {
    app.state::<AppState>().overlay.corner.lock().map(|c| c.clone()).unwrap_or_else(|_| "bottom-right".into())
}

fn set_corner(app: &AppHandle, corner: String) {
    if let Ok(mut c) = app.state::<AppState>().overlay.corner.lock() {
        *c = corner;
    }
}

fn settings(app: &AppHandle) -> MascotSettings {
    app.state::<AppState>().db.with(settings_repo::load).map(|s| s.mascot).unwrap_or_default()
}

pub fn in_quiet_hours(m: &MascotSettings) -> bool {
    if !m.quiet_hours_enabled {
        return false;
    }
    match (parse_time(&m.quiet_start), parse_time(&m.quiet_end)) {
        (Some(s), Some(e)) => in_time_range(Local::now().time(), s, e),
        _ => false,
    }
}

/// Central policy: returns why an appearance must not be shown right now, if anything.
pub fn blocked_reason(app: &AppHandle, kind: AppearanceKind, source: Option<AlertSource>) -> Option<&'static str> {
    if kind == AppearanceKind::Preview {
        return None;
    }
    let m = settings(app);
    let state = app.state::<AppState>();
    if !m.enabled {
        return Some("mascot disabled");
    }
    if state.overlay.is_paused() {
        return Some("paused");
    }
    if in_quiet_hours(&m) {
        return Some("quiet hours");
    }
    if m.avoid_fullscreen && fullscreen::foreground_is_fullscreen() {
        return Some("fullscreen app in front");
    }
    let enabled = match kind {
        AppearanceKind::Scheduled => {
            m.scheduled.enabled
                && match source {
                    Some(AlertSource::Routine) => m.scheduled.routines,
                    Some(AlertSource::Task) => m.scheduled.tasks,
                    Some(AlertSource::Reminder) => m.scheduled.events,
                    None => true,
                }
        }
        AppearanceKind::Celebration => m.scheduled.celebrate_completions,
        AppearanceKind::Random => m.random.enabled,
        AppearanceKind::Preview => true,
    };
    (!enabled).then_some("turned off in settings")
}

pub fn allowed(app: &AppHandle, kind: AppearanceKind, source: Option<AlertSource>) -> bool {
    blocked_reason(app, kind, source).is_none()
}

pub fn create_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(w) = app.get_webview_window(LABEL) {
        return Ok(w);
    }
    let builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("mascot.html".into()))
        .title("TickBit Mascot")
        .inner_size(300.0, 320.0)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .visible(false)
        .visible_on_all_workspaces(false)
        .additional_browser_args(crate::platform::BROWSER_ARGS);
    builder.build()
}

/// Queues/sends an appearance after checking the policy.
pub fn request(app: &AppHandle, appearance: Appearance, source: Option<AlertSource>) -> bool {
    if let Some(reason) = blocked_reason(app, appearance.kind, source) {
        log::info!("mascot {:?} appearance skipped: {reason}", appearance.kind);
        return false;
    }
    if appearance.kind == AppearanceKind::Random {
        app.state::<AppState>().overlay.record_random();
    }
    show_now(app, appearance);
    true
}

/// Celebrates a completion if the user has celebrations enabled.
pub fn celebrate(app: &AppHandle, event: &str, title: &str) {
    let lines: &[&str] = if event == "routineCompleted" {
        &["{t} done! Keep the streak going!", "Yes! {t} complete!", "{t}: checked off. Proud of you!"]
    } else {
        &["Nice work on \"{t}\"!", "Done and done!", "One less thing. Great job!"]
    };
    let line = lines[fastrand::usize(..lines.len())].replace("{t}", title);
    let mut a = Appearance::new(event, line, None).kind(AppearanceKind::Celebration);
    a.duration_ms = 5_000;
    request(app, a, None);
}

pub fn show_now(app: &AppHandle, mut appearance: Appearance) {
    let state = app.state::<AppState>();
    let m = settings(app);
    // Real visits use the configured display time; previews/celebrations keep their own.
    if matches!(appearance.kind, AppearanceKind::Scheduled | AppearanceKind::Random) {
        appearance.duration_ms = u64::from(m.display_seconds) * 1000;
    }
    state.overlay.generation.fetch_add(1, Ordering::SeqCst); // cancels any pending release
    if !state.overlay.ready.load(Ordering::SeqCst) {
        if let Ok(mut p) = state.overlay.pending.lock() {
            p.push(appearance);
        }
        spawn_create_window(app);
        return;
    }
    let Ok(window) = create_window(app) else { return };
    if !state.overlay.is_visible() {
        set_corner(app, resolve_corner(&m));
        reposition(app);
        show_without_focus(&window);
        state.overlay.visible.store(true, Ordering::SeqCst);
        start_hit_test_poller(app.clone());
    }
    if let Ok(mut t) = state.overlay.last_shown.lock() {
        *t = Some(Instant::now());
    }
    appearance.corner = current_corner(app);
    schedule_watchdog(app, appearance.duration_ms);
    let _ = window.emit_to(LABEL, MASCOT_APPEAR, appearance);
}

pub fn hide(app: &AppHandle) {
    let state = app.state::<AppState>();
    let _ = app.emit_to(LABEL, MASCOT_HIDE, ());
    if let Some(w) = app.get_webview_window(LABEL) {
        hide_window(&w);
    }
    state.overlay.visible.store(false, Ordering::SeqCst);
    schedule_release(app);
}

/// Builds the overlay off the calling thread (window creation inside a sync
/// command can deadlock on Windows). Queued appearances play once it reports ready.
fn spawn_create_window(app: &AppHandle) {
    let state = app.state::<AppState>();
    if app.get_webview_window(LABEL).is_some() || state.overlay.creating.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        if let Err(e) = create_window(&app) {
            log::error!("could not create mascot window: {e}");
        }
        app.state::<AppState>().overlay.creating.store(false, Ordering::SeqCst);
    });
}

/// Safety net: if the overlay page never reports a visit as finished (e.g. it
/// crashed), hide it a minute after the visit should have ended.
fn schedule_watchdog(app: &AppHandle, duration_ms: u64) {
    let gen = app.state::<AppState>().overlay.generation.load(Ordering::SeqCst);
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(duration_ms) + Duration::from_secs(60));
        let state = app.state::<AppState>();
        if state.overlay.generation.load(Ordering::SeqCst) == gen && state.overlay.is_visible() {
            log::warn!("mascot visit did not finish on its own; hiding");
            hide(&app);
        }
    });
}

/// Destroys the hidden overlay after `IDLE_RELEASE` unless it was shown again.
fn schedule_release(app: &AppHandle) {
    let gen = app.state::<AppState>().overlay.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(IDLE_RELEASE);
        let state = app.state::<AppState>();
        if state.overlay.generation.load(Ordering::SeqCst) != gen || state.overlay.is_visible() {
            return;
        }
        if let Some(w) = app.get_webview_window(LABEL) {
            state.overlay.ready.store(false, Ordering::SeqCst);
            let _ = w.destroy();
        }
    });
}

/// Places the overlay in the configured corner of the configured monitor.
pub fn reposition(app: &AppHandle) {
    let Some(window) = app.get_webview_window(LABEL) else { return };
    let m = settings(app);
    let monitor = match m.monitor.as_str() {
        "cursor" => app
            .cursor_position()
            .ok()
            .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten()),
        "primary" => None,
        n => n.parse::<usize>().ok().and_then(|i| app.available_monitors().ok()?.into_iter().nth(i)),
    }
    .or_else(|| app.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else { return };

    // The page reports its size in physical pixels (it knows its real zoom,
    // which includes Windows text scaling); only the user's edge offset is logical.
    let scale = monitor.scale_factor();
    let (pw, ph) = *app.state::<AppState>().overlay.size.lock().unwrap_or_else(|e| e.into_inner());
    let (w, h) = (pw.round() as i32, ph.round() as i32);
    let area = monitor.work_area();
    let (ax, ay) = (area.position.x, area.position.y);
    let (aw, ah) = (area.size.width as i32, area.size.height as i32);
    let (ox, oy) = ((f64::from(m.offset_x) * scale) as i32, (f64::from(m.offset_y) * scale) as i32);
    let corner = current_corner(app);
    let x = if corner.ends_with("left") { ax + ox } else { ax + aw - w - ox };
    let y = if corner.starts_with("top") { ay + oy } else { ay + ah - h - oy };
    let _ = window.set_size(PhysicalSize::new(w.max(1) as u32, h.max(1) as u32));
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

/// Shows the overlay through tao so its cached visibility always matches the
/// real window. (Raw Win32 ShowWindow desynced that cache, and tao's next style
/// update — e.g. toggling click-through — silently hid the window again.)
/// The window is built non-focusable (WS_EX_NOACTIVATE on Windows), so showing
/// it does not take keyboard focus.
fn show_without_focus(window: &WebviewWindow) {
    let _ = window.show();
    let _ = window.set_always_on_top(true);
}

fn hide_window(window: &WebviewWindow) {
    let _ = window.hide();
}

/// While visible, toggles click-through so only the sprite and bubble capture
/// the mouse; transparent areas pass clicks to whatever is underneath.
fn start_hit_test_poller(app: AppHandle) {
    let state = app.state::<AppState>();
    if state.overlay.poller_running.swap(true, Ordering::SeqCst) {
        log::debug!("hit-test poller already running");
        return;
    }
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        let mut ignoring: Option<bool> = None;
        log::debug!("hit-test poller started");
        while state.overlay.is_visible() {
            if let (Some(w), Ok(cursor)) = (app.get_webview_window(LABEL), app.cursor_position()) {
                if let Ok(pos) = w.outer_position() {
                    // Cursor and regions are both physical pixels: no DPI conversion needed.
                    let lx = cursor.x - f64::from(pos.x);
                    let ly = cursor.y - f64::from(pos.y);
                    let inside = state
                        .overlay
                        .hit_regions
                        .lock()
                        .map(|rs| rs.iter().any(|r| lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h))
                        .unwrap_or(true);
                    let ignore = !inside;
                    if ignoring != Some(ignore) {
                        let regions: Vec<String> = state
                            .overlay
                            .hit_regions
                            .lock()
                            .map(|rs| rs.iter().map(|r| format!("({:.0},{:.0} {:.0}x{:.0})", r.x, r.y, r.w, r.h)).collect())
                            .unwrap_or_default();
                        log::debug!(
                            "hit-test: cursor=({lx:.0},{ly:.0}) inside={inside} regions={}",
                            regions.join(" ")
                        );
                        let _ = w.set_ignore_cursor_events(ignore);
                        ignoring = Some(ignore);
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(40));
        }
        state.overlay.poller_running.store(false, Ordering::SeqCst);
        log::debug!("hit-test poller stopped");
    });
}

/// Placement settings changed: pick the corner again and move a visible overlay live.
pub fn relayout(app: &AppHandle) {
    set_corner(app, resolve_corner(&settings(app)));
    reposition(app);
    let _ = app.emit_to(LABEL, MASCOT_LAYOUT, current_corner(app));
}

/// Hides the overlay immediately (e.g. ending a placement preview).
#[tauri::command]
pub fn mascot_hide(app: AppHandle) {
    hide(&app);
}

// ---------------- commands used by the overlay window ----------------

#[tauri::command]
pub fn mascot_overlay_ready(app: AppHandle) {
    let state = app.state::<AppState>();
    state.overlay.ready.store(true, Ordering::SeqCst);
    let pending: Vec<Appearance> = match state.overlay.pending.lock() {
        Ok(mut p) => p.drain(..).collect(),
        Err(_) => Vec::new(),
    };
    for a in pending {
        show_now(&app, a);
    }
}

/// Called by the overlay after its exit animation when nothing is queued.
#[tauri::command]
pub fn mascot_overlay_done(app: AppHandle) {
    hide(&app);
}

#[tauri::command]
pub fn mascot_overlay_resize(app: AppHandle, width: f64, height: f64) {
    let state = app.state::<AppState>();
    if let Ok(mut s) = state.overlay.size.lock() {
        // Physical pixels; generous upper bound for large sprites on 4K / 300% displays.
        *s = (width.clamp(120.0, 3000.0), height.clamp(120.0, 3000.0));
    }
    reposition(&app);
}

#[tauri::command]
pub fn mascot_overlay_hit_regions(app: AppHandle, rects: Vec<HitRect>) {
    let state = app.state::<AppState>();
    if let Ok(mut r) = state.overlay.hit_regions.lock() {
        *r = rects.into_iter().take(16).collect();
    };
}

/// User dismissed a random visit: back off for the configured cooldown.
#[tauri::command]
pub fn mascot_overlay_dismissed(app: AppHandle, kind: AppearanceKind) {
    if kind == AppearanceKind::Random {
        let minutes = settings(&app).random.cooldown_after_dismiss_minutes;
        app.state::<AppState>().overlay.start_random_cooldown(minutes);
    }
}

#[tauri::command]
pub fn mascot_pause(app: AppHandle, minutes: u64) {
    app.state::<AppState>().overlay.pause_for(minutes.min(24 * 60));
    if minutes > 0 {
        hide(&app);
    }
}

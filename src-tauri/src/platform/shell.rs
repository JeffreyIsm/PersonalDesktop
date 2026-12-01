//! Window management and app-level commands (main window, studio, quit).
//!
//! Lightweight by design: closing the main window to the tray *destroys* it,
//! which shuts down its browser processes. It is rebuilt from its config the
//! next time you open it (size/position are restored by the window-state plugin).
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::core::events::{data_changed, Domain, NAVIGATE, QUICK_ADD, STUDIO_OPEN};
use crate::core::time::fmt_date;
use crate::core::validate;
use crate::error::{invalid, AppResult};
use crate::features::reminders::model::{Alert, AlertSource};
use crate::features::{reminders, routines, settings, tasks};
use crate::platform::{efficiency, overlay};
use crate::state::AppState;

pub const MAIN: &str = "main";
pub const STUDIO: &str = "studio";

/// Set while we close the main window to the tray (vs. a close that should quit).
static CLOSING_TO_TRAY: AtomicBool = AtomicBool::new(false);

/// Returns the main window, building it if needed. `query` (e.g. `route=tasks`)
/// is passed to a freshly built window since it can't receive events yet.
fn ensure_main(app: &AppHandle, query: Option<&str>) -> Option<WebviewWindow> {
    if let Some(w) = app.get_webview_window(MAIN) {
        return Some(w);
    }
    let mut cfg = app.config().app.windows.iter().find(|w| w.label == MAIN)?.clone();
    if let Some(q) = query {
        cfg.url = WebviewUrl::App(format!("index.html?{q}").into());
    }
    let window = match WebviewWindowBuilder::from_config(app, &cfg).and_then(|b| b.build()) {
        Ok(w) => w,
        Err(e) => {
            log::error!("could not open main window: {e}");
            return None;
        }
    };
    let on_top = app.state::<AppState>().db.with(settings::repo::load).map(|s| s.always_on_top).unwrap_or(false);
    let _ = window.set_always_on_top(on_top);
    efficiency::set_background(false);
    Some(window)
}

fn show_main_with(app: &AppHandle, query: Option<&str>) {
    if let Some(w) = ensure_main(app, query) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn show_main(app: &AppHandle) {
    show_main_with(app, None);
}

/// Sends the main window to the tray by destroying it (frees its memory).
pub fn hide_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        CLOSING_TO_TRAY.store(true, Ordering::SeqCst);
        let _ = w.close();
    }
}

/// Window-event hook: decides whether closing the main window quits the app.
pub fn on_main_close_requested(app: &AppHandle) {
    let to_tray = CLOSING_TO_TRAY.swap(false, Ordering::SeqCst)
        || app.state::<AppState>().db.with(settings::repo::load).map(|s| s.close_to_tray).unwrap_or(true);
    if !to_tray {
        app.exit(0);
    }
}

pub fn on_main_destroyed() {
    efficiency::set_background(true);
}

pub fn toggle_main(app: &AppHandle) {
    match app.get_webview_window(MAIN) {
        Some(w) if w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false) => hide_main(app),
        _ => show_main(app),
    }
}

pub fn navigate(app: &AppHandle, route: &str) {
    if app.get_webview_window(MAIN).is_some() {
        show_main(app);
        let _ = app.emit_to(MAIN, NAVIGATE, route);
    } else {
        show_main_with(app, Some(&format!("route={route}")));
    }
}

pub fn quick_add(app: &AppHandle) {
    if app.get_webview_window(MAIN).is_some() {
        show_main(app);
        let _ = app.emit_to(MAIN, QUICK_ADD, ());
    } else {
        show_main_with(app, Some("quickadd=1"));
    }
}

/// Close button on the main window: to the tray or quit, per settings.
#[tauri::command]
pub fn main_close(app: AppHandle, state: State<AppState>) -> AppResult<()> {
    if state.db.with(settings::repo::load)?.close_to_tray {
        hide_main(&app);
    } else {
        app.exit(0);
    }
    Ok(())
}

/// Hide to tray regardless of the close setting (Escape key).
#[tauri::command]
pub fn main_hide(app: AppHandle) {
    hide_main(&app);
}

#[tauri::command]
pub fn app_quit(app: AppHandle) {
    app.exit(0);
}

/// Opens (or focuses) the mascot studio. Async so window creation never
/// blocks the main thread on Windows.
#[tauri::command]
pub async fn open_studio(app: AppHandle, mascot_id: Option<String>) -> AppResult<()> {
    if let Some(id) = &mascot_id {
        validate::id(id)?;
    }
    if let Some(w) = app.get_webview_window(STUDIO) {
        w.unminimize()?;
        w.show()?;
        w.set_focus()?;
        if mascot_id.is_some() {
            app.emit_to(STUDIO, STUDIO_OPEN, mascot_id)?;
        }
        return Ok(());
    }
    let url = match &mascot_id {
        Some(id) => format!("studio.html?mascot={id}"),
        None => "studio.html".into(),
    };
    let window = WebviewWindowBuilder::new(&app, STUDIO, WebviewUrl::App(url.into()))
        .title("TickBit Studio")
        .inner_size(1280.0, 820.0)
        .min_inner_size(980.0, 640.0)
        .decorations(false)
        .shadow(true)
        .resizable(true)
        .center()
        .visible(true)
        .additional_browser_args(crate::platform::BROWSER_ARGS)
        .build()?;
    {
        use tauri_plugin_window_state::{StateFlags, WindowExt};
        let _ = window.restore_state(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED);
    }
    efficiency::set_background(false);
    Ok(())
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum OverlayAction {
    Done,
    Snooze,
    Dismiss,
    Open,
}

/// Actions from the mascot's speech bubble. Async because "Open" may need to
/// build the main window, which must not happen inside a sync command.
#[tauri::command]
pub async fn mascot_overlay_action(
    app: AppHandle,
    state: State<'_, AppState>,
    action: OverlayAction,
    alert: Option<Alert>,
) -> AppResult<()> {
    match (action, alert) {
        (OverlayAction::Open, alert) => {
            let route = match alert.map(|a| a.source) {
                Some(AlertSource::Routine) => "routines",
                Some(AlertSource::Task) => "tasks",
                Some(AlertSource::Reminder) => "events",
                None => "daily",
            };
            navigate(&app, route);
        }
        (OverlayAction::Done, Some(a)) => {
            validate::id(&a.source_id)?;
            match a.source {
                AlertSource::Task => {
                    let t = state.db.with(|c| {
                        let t = tasks::repo::set_completed(c, &a.source_id, true)?;
                        reminders::missed::clear_source(c, AlertSource::Task, &a.source_id)?;
                        Ok(t)
                    })?;
                    data_changed(&app, Domain::Tasks);
                    overlay::celebrate(&app, "taskCompleted", &t.title);
                }
                AlertSource::Routine => {
                    let today = fmt_date(chrono::Local::now().date_naive());
                    let r = state.db.with(|c| {
                        routines::repo::set_completion(c, &a.source_id, &today, true)?;
                        reminders::missed::clear_source(c, AlertSource::Routine, &a.source_id)?;
                        routines::repo::get(c, &a.source_id)
                    })?;
                    data_changed(&app, Domain::Routines);
                    overlay::celebrate(&app, "routineCompleted", &r.title);
                }
                AlertSource::Reminder => {
                    state.db.with(|c| {
                        reminders::repo::set_dismissed(c, &a.source_id, true)?;
                        reminders::missed::clear_source(c, AlertSource::Reminder, &a.source_id)
                    })?;
                    data_changed(&app, Domain::Reminders);
                }
            }
        }
        (OverlayAction::Snooze, Some(a)) => {
            let minutes = state.db.with(settings::repo::load)?.snooze_minutes;
            reminders::commands::alert_snooze(state, a, minutes)?;
        }
        (OverlayAction::Dismiss, Some(a)) => {
            reminders::commands::alert_dismiss(app, state, a)?;
        }
        (_, None) => return Err(invalid("this action needs an alert")),
    }
    Ok(())
}

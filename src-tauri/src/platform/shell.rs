//! Window management and app-level commands (main window, studio, quit).
use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

use crate::core::events::{data_changed, Domain, NAVIGATE, QUICK_ADD, STUDIO_OPEN};
use crate::core::time::fmt_date;
use crate::core::validate;
use crate::error::{invalid, AppResult};
use crate::features::reminders::model::{Alert, AlertSource};
use crate::features::{reminders, routines, settings, tasks};
use crate::platform::overlay;
use crate::state::AppState;

pub const MAIN: &str = "main";
pub const STUDIO: &str = "studio";

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn toggle_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let visible = w.is_visible().unwrap_or(false);
        let focused = w.is_focused().unwrap_or(false);
        if visible && focused {
            let _ = w.hide();
        } else {
            show_main(app);
        }
    }
}

pub fn navigate(app: &AppHandle, route: &str) {
    show_main(app);
    let _ = app.emit_to(MAIN, NAVIGATE, route);
}

pub fn quick_add(app: &AppHandle) {
    show_main(app);
    let _ = app.emit_to(MAIN, QUICK_ADD, ());
}

/// Close button on the main window: hide to tray or quit, per settings.
#[tauri::command]
pub fn main_close(app: AppHandle, state: State<AppState>) -> AppResult<()> {
    let s = state.db.with(settings::repo::load)?;
    if s.close_to_tray {
        if let Some(w) = app.get_webview_window(MAIN) {
            w.hide()?;
        }
    } else {
        app.exit(0);
    }
    Ok(())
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
        .title("Daybit Studio")
        .inner_size(1280.0, 820.0)
        .min_inner_size(980.0, 640.0)
        .decorations(false)
        .shadow(true)
        .resizable(true)
        .center()
        .visible(true)
        .build()?;
    {
        use tauri_plugin_window_state::{StateFlags, WindowExt};
        let _ = window.restore_state(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED);
    }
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

/// Actions from the mascot's speech bubble.
#[tauri::command]
pub fn mascot_overlay_action(
    app: AppHandle,
    state: State<AppState>,
    action: OverlayAction,
    alert: Option<Alert>,
) -> AppResult<()> {
    match (action, alert) {
        (OverlayAction::Open, alert) => {
            let route = match alert.map(|a| a.source) {
                Some(AlertSource::Routine) => "routines",
                Some(AlertSource::Task) => "tasks",
                _ => "daily",
            };
            navigate(&app, route);
        }
        (OverlayAction::Done, Some(a)) => {
            validate::id(&a.source_id)?;
            match a.source {
                AlertSource::Task => {
                    let t = state.db.with(|c| tasks::repo::set_completed(c, &a.source_id, true))?;
                    data_changed(&app, Domain::Tasks);
                    overlay::celebrate(&app, "taskCompleted", &t.title);
                }
                AlertSource::Routine => {
                    let today = fmt_date(chrono::Local::now().date_naive());
                    let r = state.db.with(|c| {
                        routines::repo::set_completion(c, &a.source_id, &today, true)?;
                        routines::repo::get(c, &a.source_id)
                    })?;
                    data_changed(&app, Domain::Routines);
                    overlay::celebrate(&app, "routineCompleted", &r.title);
                }
                AlertSource::Reminder => {
                    state.db.with(|c| reminders::repo::set_dismissed(c, &a.source_id, true))?;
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

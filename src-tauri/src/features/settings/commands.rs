use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use super::model::AppSettings;
use super::repo;
use crate::core::events::{data_changed, Domain};
use crate::error::AppResult;
use crate::platform;
use crate::state::AppState;

#[tauri::command]
pub fn settings_get(state: State<AppState>) -> AppResult<AppSettings> {
    state.db.with(repo::load)
}

/// Saves settings and applies their desktop side effects.
#[tauri::command]
pub fn settings_update(app: AppHandle, state: State<AppState>, settings: AppSettings) -> AppResult<AppSettings> {
    let settings = settings.validated()?;
    let previous = state.db.with(repo::load)?;
    state.db.with(|c| repo::save(c, &settings))?;
    apply_side_effects(&app, &previous, &settings);
    data_changed(&app, Domain::Settings);
    Ok(settings)
}

pub fn apply_side_effects(app: &AppHandle, previous: &AppSettings, next: &AppSettings) {
    if previous.always_on_top != next.always_on_top {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.set_always_on_top(next.always_on_top);
        }
    }
    if previous.global_shortcut != next.global_shortcut {
        platform::shortcuts::register(app, &previous.global_shortcut, &next.global_shortcut);
    }
    if previous.launch_at_startup != next.launch_at_startup {
        platform::autostart::apply(app, next.launch_at_startup);
    }
    if !next.mascot.enabled && previous.mascot.enabled {
        platform::overlay::hide(app);
    }
    if previous.mascot.position != next.mascot.position || previous.mascot.monitor != next.mascot.monitor {
        platform::overlay::relayout(app);
    } else if previous.mascot.scale != next.mascot.scale
        || previous.mascot.offset_x != next.mascot.offset_x
        || previous.mascot.offset_y != next.mascot.offset_y
    {
        platform::overlay::reposition(app);
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub platform: &'static str,
    pub data_dir: String,
    pub mascots_dir: String,
}

#[tauri::command]
pub fn app_info(app: AppHandle, state: State<AppState>) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        platform: std::env::consts::OS,
        data_dir: state.paths.data_dir.display().to_string(),
        mascots_dir: state.paths.mascots_dir.display().to_string(),
    }
}

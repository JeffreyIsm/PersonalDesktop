//! Launch at login (Windows registry Run key / macOS LaunchAgent).
use tauri::AppHandle;
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

pub const MINIMIZED_FLAG: &str = "--minimized";

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![MINIMIZED_FLAG]))
}

pub fn apply(app: &AppHandle, enabled: bool) {
    let launcher = app.autolaunch();
    let result = if enabled { launcher.enable() } else { launcher.disable() };
    if let Err(e) = result {
        log::warn!("failed to update launch-at-startup: {e}");
    }
}

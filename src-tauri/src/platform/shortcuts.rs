//! Global keyboard shortcut that toggles the main window.
use std::str::FromStr;

use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::platform::shell;

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                shell::toggle_main(app);
            }
        })
        .build()
}

/// Swaps the registered shortcut. Invalid or taken shortcuts are logged, not fatal.
pub fn register(app: &AppHandle, previous: &str, next: &str) {
    let gs = app.global_shortcut();
    if let Ok(old) = Shortcut::from_str(previous) {
        let _ = gs.unregister(old);
    }
    if next.trim().is_empty() {
        return;
    }
    match Shortcut::from_str(next) {
        Ok(s) => {
            if let Err(e) = gs.register(s) {
                log::warn!("could not register global shortcut '{next}': {e}");
            }
        }
        Err(e) => log::warn!("invalid global shortcut '{next}': {e}"),
    }
}

//! System tray (Windows notification area / macOS menu bar).
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

use crate::platform::{overlay, shell};
use crate::state::AppState;

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "Show / Hide TickBit", true, None::<&str>)?;
    let add = MenuItem::with_id(app, "add-task", "Add Task…", true, None::<&str>)?;
    let wave = MenuItem::with_id(app, "mascot-wave", "Say hi to your mascot", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "mascot-pause", "Pause mascot for 1 hour", true, None::<&str>)?;
    let studio = MenuItem::with_id(app, "studio", "Open Mascot Studio", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit TickBit", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&toggle, &add, &sep1, &wave, &pause, &studio, &sep2, &quit])?;

    let mut builder = TrayIconBuilder::with_id("tickbit-tray")
        .tooltip("TickBit")
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => shell::toggle_main(app),
            "add-task" => shell::quick_add(app),
            "mascot-wave" => {
                let a = overlay::Appearance::new("click", "Hi! I'm right here whenever you need me.".into(), None);
                overlay::show_now(app, a);
            }
            "mascot-pause" => {
                app.state::<AppState>().overlay.pause_for(60);
                overlay::hide(app);
            }
            "studio" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = shell::open_studio(app, None).await;
                });
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                if !cfg!(target_os = "macos") {
                    shell::toggle_main(tray.app_handle());
                }
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

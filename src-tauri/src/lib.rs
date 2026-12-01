//! Daybit backend. Layout:
//! - `core`      cross-cutting helpers (events, time, validation)
//! - `db`        SQLite connection + versioned migrations
//! - `features`  one module per domain (model → repo → commands)
//! - `platform`  desktop integrations (overlay, tray, shortcuts, autostart)
//! - `scheduler` background alert/appearance engine
pub mod core;
pub mod db;
pub mod error;
pub mod features;
pub mod platform;
pub mod scheduler;
pub mod seed;
pub mod state;

use std::fs;

use tauri::{Manager, RunEvent, WindowEvent};

use crate::features::{daily, mascots, reminders, routines, settings, tasks};
use crate::platform::{autostart, overlay, shell, shortcuts, tray};
use crate::state::{AppPaths, AppState};

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| shell::show_main(app)))
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .max_file_size(2_000_000)
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(shortcuts::plugin())
        .plugin(autostart::plugin())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&[overlay::LABEL])
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all() & !tauri_plugin_window_state::StateFlags::VISIBLE,
                )
                .build(),
        )
        .setup(|app| {
            let handle = app.handle().clone();
            let data_dir = app.path().app_data_dir()?;
            let mascots_dir = data_dir.join("mascots");
            fs::create_dir_all(&mascots_dir)?;
            let db = db::Db::open(&data_dir.join("daybit.sqlite3"))?;
            seed::run(&db)?;
            let prefs = db.with(settings::repo::load)?;
            app.manage(AppState {
                db,
                paths: AppPaths { data_dir, mascots_dir },
                overlay: overlay::OverlayState::default(),
            });
            if let Err(e) = mascots::commands::seed_samples(&handle, false) {
                log::warn!("sample mascots not seeded: {e}");
            }

            tray::create(&handle)?;
            shortcuts::register(&handle, "", &prefs.global_shortcut);
            overlay::create_window(&handle)?;

            if let Some(main) = app.get_webview_window(shell::MAIN) {
                let _ = main.set_always_on_top(prefs.always_on_top);
                let minimized = std::env::args().any(|a| a == autostart::MINIMIZED_FLAG);
                if !(minimized || prefs.start_minimized) {
                    let _ = main.show();
                    let _ = main.set_focus();
                }
            }
            scheduler::start(handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            // The main window hides to the tray instead of closing.
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == shell::MAIN {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            // tasks
            tasks::commands::lists_list,
            tasks::commands::list_create,
            tasks::commands::list_update,
            tasks::commands::list_delete,
            tasks::commands::lists_reorder,
            tasks::commands::tasks_list,
            tasks::commands::task_create,
            tasks::commands::task_update,
            tasks::commands::task_set_completed,
            tasks::commands::task_delete,
            tasks::commands::tasks_reorder,
            // routines
            routines::commands::routines_list,
            routines::commands::routine_create,
            routines::commands::routine_update,
            routines::commands::routine_set_enabled,
            routines::commands::routine_delete,
            routines::commands::routines_reorder,
            routines::commands::routine_set_completed,
            routines::commands::routine_history,
            // reminders
            reminders::commands::reminders_list,
            reminders::commands::reminder_create,
            reminders::commands::reminder_update,
            reminders::commands::reminder_delete,
            reminders::commands::reminder_set_dismissed,
            reminders::commands::alert_snooze,
            reminders::commands::alert_dismiss,
            // daily
            daily::daily_overview,
            // mascots
            mascots::commands::mascots_list,
            mascots::commands::mascot_get,
            mascots::commands::mascot_get_active,
            mascots::commands::mascot_save,
            mascots::commands::mascot_duplicate,
            mascots::commands::mascot_delete,
            mascots::commands::mascot_export,
            mascots::commands::mascot_import,
            mascots::commands::mascot_preview,
            mascots::commands::mascots_restore_samples,
            // overlay
            overlay::mascot_overlay_ready,
            overlay::mascot_overlay_done,
            overlay::mascot_overlay_resize,
            overlay::mascot_overlay_hit_regions,
            overlay::mascot_overlay_dismissed,
            overlay::mascot_pause,
            shell::mascot_overlay_action,
            // settings & shell
            settings::commands::settings_get,
            settings::commands::settings_update,
            settings::commands::app_info,
            shell::main_close,
            shell::app_quit,
            shell::open_studio,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Daybit");

    app.run(|_app, event| {
        if let RunEvent::ExitRequested { api, code, .. } = event {
            // Closing the last window should not quit; only explicit Quit does.
            if code.is_none() {
                api.prevent_exit();
            }
        }
    });
}

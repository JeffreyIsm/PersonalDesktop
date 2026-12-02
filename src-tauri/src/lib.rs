//! TickBit backend. Layout:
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

use crate::features::{calendar, daily, mascots, reminders, routines, settings, tasks};
use crate::platform::{autostart, overlay, shell, shortcuts, tray};
use crate::state::{AppPaths, AppState};

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| shell::show_main(app)))
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                // Detailed logs (incl. cursor hit-testing) only in dev builds and
                // the desktop smoke test; installed copies log Info and above.
                .level_for(
                    "tickbit_lib",
                    if cfg!(debug_assertions) || std::env::args().any(|a| a == "--smoke-test") {
                        log::LevelFilter::Debug
                    } else {
                        log::LevelFilter::Info
                    },
                )
                .max_file_size(2_000_000)
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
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
            // Before any webview starts, so its helper processes inherit low priority.
            platform::efficiency::init();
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
                updater: platform::updater::UpdaterState::default(),
            });
            if let Err(e) = mascots::commands::seed_samples(&handle, false) {
                log::warn!("sample mascots not seeded: {e}");
            }

            tray::create(&handle)?;
            shortcuts::register(&handle, "", &prefs.global_shortcut);

            // Windows are created only when needed (the mascot overlay on its first
            // appearance), so a tray-only TickBit runs no browser processes at all.
            let minimized = std::env::args().any(|a| a == autostart::MINIMIZED_FLAG);
            if !(minimized || prefs.start_minimized) {
                shell::show_main(&handle);
            }
            // `--smoke-test`: show a long preview shortly after launch so
            // scripts/smoke-overlay.ps1 can exercise the overlay end to end.
            if std::env::args().any(|a| a == "--smoke-test") {
                let h = handle.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(8));
                    let mut a = overlay::Appearance::new("reminder", "Smoke test: click my ✕".into(), None);
                    a.duration_ms = 60_000;
                    overlay::show_now(&h, a);
                });
            }
            // First update check about a minute after launch (never blocks startup).
            {
                let h = handle.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(60));
                    platform::updater::check_in_background(&h);
                });
            }
            scheduler::start(handle);
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { .. } if window.label() == shell::MAIN => {
                shell::on_main_close_requested(window.app_handle());
            }
            WindowEvent::Destroyed => {
                // Back to efficiency mode once no user-facing window is left.
                let app = window.app_handle();
                let label = window.label();
                let other_open = [shell::MAIN, shell::STUDIO]
                    .iter()
                    .any(|l| *l != label && app.get_webview_window(l).is_some());
                if (label == shell::MAIN || label == shell::STUDIO) && !other_open {
                    shell::on_main_destroyed();
                }
            }
            _ => {}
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
            reminders::commands::missed_list,
            reminders::commands::missed_dismiss,
            // daily
            daily::daily_overview,
            calendar::calendar_range,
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
            overlay::mascot_overlay_missed,
            overlay::mascot_hide,
            shell::mascot_overlay_action,
            // settings & shell
            settings::commands::settings_get,
            settings::commands::settings_update,
            settings::commands::app_info,
            shell::main_close,
            shell::main_hide,
            shell::app_quit,
            shell::open_studio,
            platform::updater::update_status,
            platform::updater::update_check,
            platform::updater::update_install,
        ])
        .build(tauri::generate_context!())
        .expect("error while building TickBit");

    app.run(|_app, event| {
        if let RunEvent::ExitRequested { api, code, .. } = event {
            // Closing the last window should not quit; only explicit Quit does.
            if code.is_none() {
                api.prevent_exit();
            }
        }
    });
}

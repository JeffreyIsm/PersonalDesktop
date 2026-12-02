//! In-app updates from GitHub Releases (Tauri updater plugin).
//!
//! - Checks ~1 minute after startup and once per day, on the first scheduler
//!   tick after midnight (so a PC that slept through midnight catches up on wake).
//! - An available update downloads in the background; the user restarts when
//!   it suits them. Nothing installs without that click.
//! - Every update is verified against the public key in `tauri.conf.json`
//!   before it can be installed, so only builds signed with your private key work.
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::core::events::UPDATE_STATUS;
use crate::core::time::now_utc_string;
use crate::error::{invalid, AppError, AppResult};
use crate::state::AppState;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum UpdateStatus {
    #[default]
    Idle,
    Checking,
    UpToDate,
    Downloading,
    Ready,
    Error,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub status: UpdateStatus,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub notes: Option<String>,
    /// 0..1 while downloading.
    pub progress: f64,
    pub last_checked: Option<String>,
    pub error: Option<String>,
}

#[derive(Default)]
pub struct UpdaterState {
    info: Mutex<UpdateInfo>,
    /// A verified, fully downloaded update waiting for the user to restart.
    pending: Mutex<Option<(Update, Vec<u8>)>>,
    busy: AtomicBool,
}

fn other(e: impl std::fmt::Display) -> AppError {
    AppError::Other(e.to_string())
}

/// Updates the shared status and broadcasts it to all windows.
fn set(app: &AppHandle, f: impl FnOnce(&mut UpdateInfo)) {
    let snapshot = {
        let state = app.state::<AppState>();
        let mut info = state.updater.info.lock().unwrap_or_else(|e| e.into_inner());
        f(&mut info);
        info.current_version = app.package_info().version.to_string();
        info.clone()
    };
    let _ = app.emit(UPDATE_STATUS, snapshot);
}

pub fn info(app: &AppHandle) -> UpdateInfo {
    let state = app.state::<AppState>();
    let mut info = state.updater.info.lock().unwrap_or_else(|e| e.into_inner()).clone();
    info.current_version = app.package_info().version.to_string();
    info
}

/// Fire-and-forget check used by the startup and daily triggers.
/// Development builds never update themselves: they'd install the released app
/// over the top, and their baked-in version can lag behind package.json.
const UPDATES_ENABLED: bool = !cfg!(debug_assertions);
const DEV_BUILD_MESSAGE: &str = "Updates are off in development builds. Installed copies update normally.";

pub fn check_in_background(app: &AppHandle) {
    if !UPDATES_ENABLED {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let _ = check(&app).await;
    });
}

pub async fn check(app: &AppHandle) -> AppResult<UpdateInfo> {
    let state = app.state::<AppState>();
    let already_ready = state.updater.pending.lock().map(|p| p.is_some()).unwrap_or(false);
    if already_ready || state.updater.busy.swap(true, Ordering::SeqCst) {
        return Ok(info(app));
    }
    let result = run_check(app).await;
    state.updater.busy.store(false, Ordering::SeqCst);
    if let Err(e) = result {
        log::info!("update check failed: {e}");
        set(app, |i| {
            i.status = UpdateStatus::Error;
            i.error = Some("Couldn't reach the update server. Check your internet connection.".into());
            i.last_checked = Some(now_utc_string());
        });
    }
    Ok(info(app))
}

async fn run_check(app: &AppHandle) -> AppResult<()> {
    set(app, |i| {
        i.status = UpdateStatus::Checking;
        i.error = None;
    });
    let update = app.updater().map_err(other)?.check().await.map_err(other)?;
    let Some(update) = update else {
        set(app, |i| {
            i.status = UpdateStatus::UpToDate;
            i.latest_version = None;
            i.last_checked = Some(now_utc_string());
        });
        return Ok(());
    };

    let version = update.version.clone();
    log::info!("update {version} available, downloading");
    set(app, |i| {
        i.status = UpdateStatus::Downloading;
        i.latest_version = Some(version.clone());
        i.notes = update.body.clone();
        i.progress = 0.0;
        i.last_checked = Some(now_utc_string());
    });

    let progress_app = app.clone();
    let mut received: u64 = 0;
    let mut last_sent = 0.0_f64;
    let bytes = update
        .download(
            move |chunk, total| {
                received += chunk as u64;
                if let Some(total) = total.filter(|t| *t > 0) {
                    let p = (received as f64 / total as f64).min(1.0);
                    if p - last_sent >= 0.02 || p >= 1.0 {
                        last_sent = p;
                        set(&progress_app, |i| i.progress = p);
                    }
                }
            },
            || {},
        )
        .await
        .map_err(other)?;

    if let Ok(mut pending) = app.state::<AppState>().updater.pending.lock() {
        *pending = Some((update, bytes));
    }
    set(app, |i| {
        i.status = UpdateStatus::Ready;
        i.progress = 1.0;
    });
    notify_ready(app, &version);
    Ok(())
}

fn notify_ready(app: &AppHandle, version: &str) {
    let _ = app
        .notification()
        .builder()
        .title(format!("TickBit {version} is ready"))
        .body("Open TickBit and click Restart to update. It only takes a few seconds.")
        .show();
}

/// Installs the downloaded update and relaunches. On Windows the installer
/// runs in passive mode (a small progress bar) and TickBit reopens afterwards.
fn install(app: &AppHandle) -> AppResult<()> {
    let pending = app.state::<AppState>().updater.pending.lock().ok().and_then(|mut p| p.take());
    let Some((update, bytes)) = pending else {
        return Err(invalid("no update is ready to install"));
    };
    log::info!("installing update {}", update.version);
    update.install(bytes).map_err(other)?;
    app.restart();
}

#[tauri::command]
pub fn update_status(app: AppHandle) -> UpdateInfo {
    info(&app)
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> AppResult<UpdateInfo> {
    if !UPDATES_ENABLED {
        return Err(invalid(DEV_BUILD_MESSAGE));
    }
    check(&app).await
}

#[tauri::command]
pub async fn update_install(app: AppHandle) -> AppResult<()> {
    if !UPDATES_ENABLED {
        return Err(invalid(DEV_BUILD_MESSAGE));
    }
    install(&app)
}

use std::path::PathBuf;

use crate::db::Db;
use crate::platform::overlay::OverlayState;
use crate::platform::updater::UpdaterState;

pub struct AppPaths {
    pub data_dir: PathBuf,
    pub mascots_dir: PathBuf,
}

/// Shared application state managed by Tauri.
pub struct AppState {
    pub db: Db,
    pub paths: AppPaths,
    pub overlay: OverlayState,
    pub updater: UpdaterState,
}

//! Event names shared by all windows. Keep in sync with `src/shared/api/events.ts`.
use serde::Serialize;
use tauri::{AppHandle, Emitter};

pub const DATA_CHANGED: &str = "data://changed";
pub const ALERT_FIRED: &str = "alerts://fired";
pub const NAVIGATE: &str = "app://navigate";
pub const QUICK_ADD: &str = "app://quick-add";
pub const DAY_CHANGED: &str = "app://day-changed";
pub const MASCOT_APPEAR: &str = "mascot://appear";
pub const MASCOT_HIDE: &str = "mascot://hide";
pub const MASCOT_LAYOUT: &str = "mascot://layout";
pub const STUDIO_OPEN: &str = "studio://open";
pub const UPDATE_STATUS: &str = "update://status";

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Domain {
    Tasks,
    Routines,
    Reminders,
    Mascots,
    Settings,
}

#[derive(Clone, Serialize)]
struct DataChanged {
    domain: Domain,
}

pub fn data_changed(app: &AppHandle, domain: Domain) {
    if let Err(e) = app.emit(DATA_CHANGED, DataChanged { domain }) {
        log::warn!("failed to emit data change: {e}");
    }
}

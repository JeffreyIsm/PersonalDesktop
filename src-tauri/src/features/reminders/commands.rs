use chrono::{Duration, Utc};
use tauri::{AppHandle, Manager, State};

use super::model::{Alert, AlertSource, Reminder, ReminderInput};
use super::missed::{self, MissedAlert};
use super::repo;
use crate::core::events::{data_changed, Domain};
use crate::core::validate;
use crate::error::{invalid, AppResult};
use crate::state::AppState;

/// Upcoming reminders plus anything from the last 24 hours.
#[tauri::command]
pub fn reminders_list(state: State<AppState>) -> AppResult<Vec<Reminder>> {
    let from = (Utc::now() - Duration::days(1)).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    state.db.with(|c| repo::starting_after(c, &from))
}

#[tauri::command]
pub fn reminder_create(app: AppHandle, state: State<AppState>, input: ReminderInput) -> AppResult<Reminder> {
    let input = input.validated()?;
    let r = state.db.with(|c| repo::insert(c, &input))?;
    data_changed(&app, Domain::Reminders);
    Ok(r)
}

#[tauri::command]
pub fn reminder_update(app: AppHandle, state: State<AppState>, id: String, input: ReminderInput) -> AppResult<Reminder> {
    validate::id(&id)?;
    let input = input.validated()?;
    let r = state.db.with(|c| repo::update(c, &id, &input))?;
    data_changed(&app, Domain::Reminders);
    Ok(r)
}

#[tauri::command]
pub fn reminder_delete(app: AppHandle, state: State<AppState>, id: String) -> AppResult<()> {
    validate::id(&id)?;
    state.db.with(|c| {
        repo::delete(c, &id)?;
        missed::clear_source(c, AlertSource::Reminder, &id)
    })?;
    data_changed(&app, Domain::Reminders);
    Ok(())
}

#[tauri::command]
pub fn reminder_set_dismissed(app: AppHandle, state: State<AppState>, id: String, dismissed: bool) -> AppResult<()> {
    validate::id(&id)?;
    state.db.with(|c| {
        repo::set_dismissed(c, &id, dismissed)?;
        if dismissed {
            missed::clear_source(c, AlertSource::Reminder, &id)?;
        }
        Ok(())
    })?;
    data_changed(&app, Domain::Reminders);
    Ok(())
}

pub(crate) fn check_alert(alert: &Alert) -> AppResult<()> {
    validate::id(&alert.source_id)?;
    if alert.key.is_empty() || alert.key.len() > 300 {
        return Err(invalid("invalid alert key"));
    }
    validate::text(&alert.title, "Alert title", 300)?;
    validate::optional_text(&alert.body, "Alert body", 600)?;
    validate::text(&alert.mascot_event, "Mascot event", 60)?;
    Ok(())
}

/// Re-delivers an alert after `minutes`.
#[tauri::command]
pub fn alert_snooze(state: State<AppState>, alert: Alert, minutes: i64) -> AppResult<()> {
    check_alert(&alert)?;
    if !(1..=24 * 60).contains(&minutes) {
        return Err(invalid("snooze must be between 1 minute and 24 hours"));
    }
    let until = (Utc::now() + Duration::minutes(minutes)).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    state.db.with(|c| repo::snooze(c, &alert, &until))
}

/// Dismisses an alert. For reminders this also stops later offsets from firing.
#[tauri::command]
pub fn alert_dismiss(app: AppHandle, state: State<AppState>, alert: Alert) -> AppResult<()> {
    check_alert(&alert)?;
    if alert.source == AlertSource::Reminder {
        state.db.with(|c| {
            repo::set_dismissed(c, &alert.source_id, true)?;
            missed::clear_source(c, AlertSource::Reminder, &alert.source_id)
        })?;
        data_changed(&app, Domain::Reminders);
    }
    Ok(())
}

/// Records a reminder the user missed and tells the windows.
pub fn record_missed(app: &AppHandle, alert: &Alert, reason: &str) {
    let state = app.state::<AppState>();
    match state.db.with(|c| missed::record(c, alert, reason)) {
        Ok(()) => {
            log::info!("missed reminder ({reason}): {}", alert.body);
            data_changed(app, Domain::Reminders);
        }
        Err(e) => log::warn!("could not record missed reminder: {e}"),
    }
}

#[tauri::command]
pub fn missed_list(state: State<AppState>) -> AppResult<Vec<MissedAlert>> {
    state.db.with(missed::list)
}

#[tauri::command]
pub fn missed_dismiss(app: AppHandle, state: State<AppState>, key: String) -> AppResult<()> {
    if key.is_empty() || key.len() > 300 {
        return Err(invalid("invalid key"));
    }
    state.db.with(|c| missed::dismiss(c, &key))?;
    data_changed(&app, Domain::Reminders);
    Ok(())
}

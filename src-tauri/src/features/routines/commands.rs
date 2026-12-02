use chrono::Local;
use tauri::{AppHandle, State};

use super::model::{HistoryDay, Routine, RoutineInput, RoutineView};
use super::repo;
use crate::core::events::{data_changed, Domain};
use crate::core::validate;
use crate::features::history;
use crate::features::reminders::{missed, model::AlertSource};
use crate::error::{invalid, AppResult};
use crate::platform::overlay;
use crate::state::AppState;

fn today() -> chrono::NaiveDate {
    Local::now().date_naive()
}

#[tauri::command]
pub fn routines_list(state: State<AppState>) -> AppResult<Vec<RoutineView>> {
    state.db.with(|c| repo::views(c, today()))
}

#[tauri::command]
pub fn routine_create(app: AppHandle, state: State<AppState>, input: RoutineInput) -> AppResult<Routine> {
    let input = input.validated()?;
    let r = state.db.with(|c| repo::insert(c, &input))?;
    data_changed(&app, Domain::Routines);
    Ok(r)
}

#[tauri::command]
pub fn routine_update(app: AppHandle, state: State<AppState>, id: String, input: RoutineInput) -> AppResult<Routine> {
    validate::id(&id)?;
    let input = input.validated()?;
    let r = state.db.with(|c| repo::update(c, &id, &input))?;
    data_changed(&app, Domain::Routines);
    Ok(r)
}

#[tauri::command]
pub fn routine_set_enabled(app: AppHandle, state: State<AppState>, id: String, enabled: bool) -> AppResult<Routine> {
    validate::id(&id)?;
    let r = state.db.with(|c| repo::set_enabled(c, &id, enabled))?;
    data_changed(&app, Domain::Routines);
    Ok(r)
}

#[tauri::command]
pub fn routine_delete(app: AppHandle, state: State<AppState>, id: String) -> AppResult<()> {
    validate::id(&id)?;
    state.db.with(|c| {
        repo::delete(c, &id)?;
        missed::clear_source(c, AlertSource::Routine, &id)
    })?;
    data_changed(&app, Domain::Routines);
    Ok(())
}

#[tauri::command]
pub fn routines_reorder(app: AppHandle, state: State<AppState>, ids: Vec<String>) -> AppResult<()> {
    ids.iter().try_for_each(|id| validate::id(id))?;
    state.db.tx(|c| repo::reorder(c, &ids))?;
    data_changed(&app, Domain::Routines);
    Ok(())
}

/// Marks a routine done/undone for a date (defaults to today).
#[tauri::command]
pub fn routine_set_completed(
    app: AppHandle,
    state: State<AppState>,
    id: String,
    completed: bool,
    date: Option<String>,
) -> AppResult<()> {
    validate::id(&id)?;
    let date = date.unwrap_or_else(|| crate::core::time::fmt_date(today()));
    validate::date(&date)?;
    let routine = state.db.with(|c| {
        repo::set_completion(c, &id, &date, completed)?;
        history::sync_routine(c, &id, &date, completed)?;
        if completed {
            missed::clear_source(c, AlertSource::Routine, &id)?;
        }
        repo::get(c, &id)
    })?;
    data_changed(&app, Domain::Routines);
    // Ticking off a past day from the calendar is bookkeeping, not a win to celebrate.
    if completed && date == crate::core::time::fmt_date(today()) {
        overlay::celebrate(&app, "routineCompleted", &routine.title);
    }
    Ok(())
}

#[tauri::command]
pub fn routine_history(state: State<AppState>, id: String, days: i64) -> AppResult<Vec<HistoryDay>> {
    validate::id(&id)?;
    if !(1..=366).contains(&days) {
        return Err(invalid("days must be between 1 and 366"));
    }
    state.db.with(|c| repo::history(c, &id, today(), days))
}

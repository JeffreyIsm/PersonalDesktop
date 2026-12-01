//! Thin Tauri command layer: validate → repository → side effects (events, mascot).
use tauri::{AppHandle, State};

use super::model::{ListInput, Task, TaskInput, TaskList};
use super::repo;
use crate::core::events::{data_changed, Domain};
use crate::core::validate;
use crate::features::reminders::{missed, model::AlertSource};
use crate::error::AppResult;
use crate::platform::overlay;
use crate::state::AppState;

#[tauri::command]
pub fn lists_list(state: State<AppState>) -> AppResult<Vec<TaskList>> {
    state.db.with(repo::lists)
}

#[tauri::command]
pub fn list_create(app: AppHandle, state: State<AppState>, input: ListInput) -> AppResult<TaskList> {
    let input = input.validated()?;
    let list = state.db.with(|c| repo::insert_list(c, &input))?;
    data_changed(&app, Domain::Tasks);
    Ok(list)
}

#[tauri::command]
pub fn list_update(app: AppHandle, state: State<AppState>, id: String, input: ListInput) -> AppResult<TaskList> {
    validate::id(&id)?;
    let input = input.validated()?;
    let list = state.db.with(|c| repo::update_list(c, &id, &input))?;
    data_changed(&app, Domain::Tasks);
    Ok(list)
}

#[tauri::command]
pub fn list_delete(app: AppHandle, state: State<AppState>, id: String) -> AppResult<()> {
    validate::id(&id)?;
    state.db.with(|c| repo::delete_list(c, &id))?;
    data_changed(&app, Domain::Tasks);
    Ok(())
}

#[tauri::command]
pub fn lists_reorder(app: AppHandle, state: State<AppState>, ids: Vec<String>) -> AppResult<()> {
    ids.iter().try_for_each(|id| validate::id(id))?;
    state.db.tx(|c| repo::reorder_lists(c, &ids))?;
    data_changed(&app, Domain::Tasks);
    Ok(())
}

#[tauri::command]
pub fn tasks_list(state: State<AppState>) -> AppResult<Vec<Task>> {
    state.db.with(repo::tasks)
}

#[tauri::command]
pub fn task_create(app: AppHandle, state: State<AppState>, input: TaskInput) -> AppResult<Task> {
    let input = input.validated()?;
    let task = state.db.with(|c| repo::insert_task(c, &input))?;
    data_changed(&app, Domain::Tasks);
    Ok(task)
}

#[tauri::command]
pub fn task_update(app: AppHandle, state: State<AppState>, id: String, input: TaskInput) -> AppResult<Task> {
    validate::id(&id)?;
    let input = input.validated()?;
    let task = state.db.with(|c| repo::update_task(c, &id, &input))?;
    data_changed(&app, Domain::Tasks);
    Ok(task)
}

#[tauri::command]
pub fn task_set_completed(app: AppHandle, state: State<AppState>, id: String, completed: bool) -> AppResult<Task> {
    validate::id(&id)?;
    let task = state.db.with(|c| {
        let task = repo::set_completed(c, &id, completed)?;
        if completed {
            missed::clear_source(c, AlertSource::Task, &id)?;
        }
        Ok(task)
    })?;
    data_changed(&app, Domain::Tasks);
    if completed {
        overlay::celebrate(&app, "taskCompleted", &task.title);
    }
    Ok(task)
}

#[tauri::command]
pub fn task_delete(app: AppHandle, state: State<AppState>, id: String) -> AppResult<()> {
    validate::id(&id)?;
    state.db.with(|c| {
        repo::delete_task(c, &id)?;
        missed::clear_source(c, AlertSource::Task, &id)
    })?;
    data_changed(&app, Domain::Tasks);
    Ok(())
}

#[tauri::command]
pub fn tasks_reorder(app: AppHandle, state: State<AppState>, list_id: String, ids: Vec<String>) -> AppResult<()> {
    validate::id(&list_id)?;
    ids.iter().try_for_each(|id| validate::id(id))?;
    state.db.tx(|c| repo::reorder_tasks(c, &list_id, &ids))?;
    data_changed(&app, Domain::Tasks);
    Ok(())
}

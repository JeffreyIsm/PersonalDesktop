use std::fs;

use serde_json::Value;
use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use super::format;
use super::store::{self, MascotMeta};
use crate::core::events::{data_changed, Domain};
use crate::core::validate;
use crate::error::{invalid, AppError, AppResult};
use crate::features::settings;
use crate::platform::overlay;
use crate::state::AppState;

const SEEDED_KEY: &str = "seeded_sample_mascots";

#[tauri::command]
pub fn mascots_list(state: State<AppState>) -> AppResult<Vec<MascotMeta>> {
    state.db.with(store::list)
}

#[tauri::command]
pub fn mascot_get(state: State<AppState>, id: String) -> AppResult<Value> {
    store::read_project(&state.paths.mascots_dir, &id)
}

/// The mascot the overlay should use: the configured one, else the first available.
#[tauri::command]
pub fn mascot_get_active(state: State<AppState>) -> AppResult<Option<Value>> {
    let (configured, all) = state.db.with(|c| Ok((settings::repo::load(c)?.mascot.active_mascot_id, store::list(c)?)))?;
    let id = configured.filter(|id| all.iter().any(|m| &m.id == id)).or_else(|| all.first().map(|m| m.id.clone()));
    match id {
        Some(id) => Ok(Some(store::read_project(&state.paths.mascots_dir, &id)?)),
        None => Ok(None),
    }
}

#[tauri::command]
pub fn mascot_save(app: AppHandle, state: State<AppState>, project: Value) -> AppResult<MascotMeta> {
    let meta = state.db.with(|c| store::save_project(c, &state.paths.mascots_dir, project, false))?;
    data_changed(&app, Domain::Mascots);
    Ok(meta)
}

#[tauri::command]
pub fn mascot_duplicate(app: AppHandle, state: State<AppState>, id: String) -> AppResult<MascotMeta> {
    let mut project = store::read_project(&state.paths.mascots_dir, &id)?;
    let name = project.get("name").and_then(Value::as_str).unwrap_or("Mascot").to_string();
    store::reidentify(&mut project, Some(format!("{name} copy")));
    let meta = state.db.with(|c| store::save_project(c, &state.paths.mascots_dir, project, false))?;
    data_changed(&app, Domain::Mascots);
    Ok(meta)
}

#[tauri::command]
pub fn mascot_delete(app: AppHandle, state: State<AppState>, id: String) -> AppResult<()> {
    validate::id(&id)?;
    state.db.with(|c| {
        if store::list(c)?.len() <= 1 {
            return Err(invalid("keep at least one mascot"));
        }
        store::delete(c, &state.paths.mascots_dir, &id)
    })?;
    data_changed(&app, Domain::Mascots);
    Ok(())
}

/// Shows a native save dialog and writes the project. Returns the path, or
/// `None` if the user cancelled. Paths never come from the webview.
#[tauri::command]
pub async fn mascot_export(app: AppHandle, state: State<'_, AppState>, id: String) -> AppResult<Option<String>> {
    let project = store::read_project(&state.paths.mascots_dir, &id)?;
    let name = project.get("name").and_then(Value::as_str).unwrap_or("mascot");
    let safe: String = name.chars().map(|c| if c.is_alphanumeric() || c == '-' { c } else { '_' }).collect();
    let picked = app
        .dialog()
        .file()
        .set_title("Export mascot")
        .add_filter("TickBit mascot", &["json"])
        .set_file_name(format!("{safe}.tickbit-mascot.json"))
        .blocking_save_file();
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
    fs::write(&path, serde_json::to_vec_pretty(&project)?)?;
    Ok(Some(path.display().to_string()))
}

#[tauri::command]
pub async fn mascot_import(app: AppHandle, state: State<'_, AppState>) -> AppResult<Option<MascotMeta>> {
    let picked = app
        .dialog()
        .file()
        .set_title("Import mascot")
        .add_filter("TickBit mascot", &["json"])
        .blocking_pick_file();
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
    let len = fs::metadata(&path)?.len() as usize;
    if len > format::MAX_BYTES {
        return Err(invalid("file is too large to be a mascot"));
    }
    let mut value: Value = serde_json::from_slice(&fs::read(&path)?)?;
    // Imports always get a new id so they never overwrite an existing mascot.
    store::reidentify(&mut value, None);
    let meta = state.db.with(|c| store::save_project(c, &state.paths.mascots_dir, value, false))?;
    data_changed(&app, Domain::Mascots);
    Ok(Some(meta))
}

/// Shows the overlay immediately with a given event (used for previews/tests).
#[tauri::command]
pub fn mascot_preview(
    app: AppHandle,
    event: String,
    message: Option<String>,
    mascot_id: Option<String>,
    duration_ms: Option<u64>,
) -> AppResult<()> {
    validate::text(&event, "event", 60)?;
    if let Some(id) = &mascot_id {
        validate::id(id)?;
    }
    let message = message.unwrap_or_else(|| "Hi there! This is how I'll show up.".into());
    validate::text(&message, "message", 200)?;
    let mut appearance = overlay::Appearance::new(&event, message, None).with_mascot(mascot_id);
    appearance.duration_ms = match duration_ms {
        Some(ms) => ms.clamp(1_000, 30 * 60_000),
        None => {
            let state = app.state::<AppState>();
            u64::from(state.db.with(settings::repo::load)?.mascot.display_seconds) * 1000
        }
    };
    overlay::show_now(&app, appearance);
    Ok(())
}

/// Copies bundled sample mascots into the user's data directory. Samples the
/// user deleted are only restored when `force` is true.
pub fn seed_samples(app: &AppHandle, force: bool) -> AppResult<usize> {
    let state = app.state::<AppState>();
    let dir = app
        .path()
        .resolve("sample-mascots", BaseDirectory::Resource)
        .map_err(|e| AppError::Other(e.to_string()))?;
    if !dir.exists() {
        log::warn!("sample mascot directory missing: {}", dir.display());
        return Ok(0);
    }
    let mut seeded: Vec<String> =
        state.db.with(|c| settings::repo::get_value(c, SEEDED_KEY))?.unwrap_or_default();
    let mut added = 0;
    for entry in fs::read_dir(&dir)? {
        let path = entry?.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let value: Value = match fs::read(&path).map_err(AppError::from).and_then(|b| Ok(serde_json::from_slice(&b)?)) {
            Ok(v) => v,
            Err(e) => {
                log::warn!("skipping sample {}: {e}", path.display());
                continue;
            }
        };
        let Some(id) = value.get("id").and_then(Value::as_str).map(String::from) else { continue };
        let exists = state.db.with(|c| store::get_meta(c, &id))?.is_some();
        if exists || (seeded.contains(&id) && !force) {
            continue;
        }
        match state.db.with(|c| store::save_project(c, &state.paths.mascots_dir, value, true)) {
            Ok(_) => {
                added += 1;
                if !seeded.contains(&id) {
                    seeded.push(id);
                }
            }
            Err(e) => log::warn!("invalid sample {}: {e}", path.display()),
        }
    }
    state.db.with(|c| settings::repo::set_value(c, SEEDED_KEY, &seeded))?;
    Ok(added)
}

#[tauri::command]
pub fn mascots_restore_samples(app: AppHandle) -> AppResult<usize> {
    let n = seed_samples(&app, true)?;
    data_changed(&app, Domain::Mascots);
    Ok(n)
}

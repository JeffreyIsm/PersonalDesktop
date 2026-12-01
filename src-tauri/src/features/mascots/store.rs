//! Mascot persistence: JSON assets on disk under `<app-data>/mascots/<id>/`,
//! metadata in SQLite. Large pixel data never goes into the database.
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::Serialize;
use serde_json::Value;

use super::format::{self, ProjectSummary};
use crate::core::time::now_utc_string;
use crate::core::validate;
use crate::error::{invalid, AppError, AppResult};

pub const ASSET_FILE: &str = "mascot.json";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MascotMeta {
    pub id: String,
    pub name: String,
    pub description: String,
    pub format_version: u32,
    pub width: u32,
    pub height: u32,
    pub is_sample: bool,
    pub created_at: String,
    pub updated_at: String,
}

fn map(r: &Row) -> rusqlite::Result<MascotMeta> {
    Ok(MascotMeta {
        id: r.get(0)?,
        name: r.get(1)?,
        description: r.get(2)?,
        format_version: r.get(3)?,
        width: r.get(4)?,
        height: r.get(5)?,
        is_sample: r.get::<_, i64>(6)? != 0,
        created_at: r.get(7)?,
        updated_at: r.get(8)?,
    })
}

const COLS: &str = "id, name, description, format_version, width, height, is_sample, created_at, updated_at";

pub fn list(conn: &Connection) -> AppResult<Vec<MascotMeta>> {
    let mut stmt = conn.prepare(&format!("SELECT {COLS} FROM mascots ORDER BY is_sample DESC, created_at"))?;
    let rows = stmt.query_map([], map)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn get_meta(conn: &Connection, id: &str) -> AppResult<Option<MascotMeta>> {
    Ok(conn.query_row(&format!("SELECT {COLS} FROM mascots WHERE id = ?1"), [id], map).optional()?)
}

fn asset_dir(root: &Path, id: &str) -> AppResult<PathBuf> {
    validate::id(id)?; // ids are UUIDs, so they can never escape `root`
    Ok(root.join(id))
}

pub fn read_project(root: &Path, id: &str) -> AppResult<Value> {
    let path = asset_dir(root, id)?.join(ASSET_FILE);
    let raw = fs::read_to_string(&path).map_err(|_| AppError::NotFound("mascot asset".into()))?;
    Ok(serde_json::from_str(&raw)?)
}

fn write_atomic(path: &Path, bytes: &[u8]) -> AppResult<()> {
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

/// Validates and writes a project, inserting or updating its metadata.
pub fn save_project(conn: &Connection, root: &Path, mut value: Value, is_sample: bool) -> AppResult<MascotMeta> {
    format::migrate(&mut value)?;
    let summary: ProjectSummary = format::validate_project(&value)?;
    let now = now_utc_string();
    if let Some(obj) = value.as_object_mut() {
        obj.insert("updatedAt".into(), Value::String(now.clone()));
        obj.entry("createdAt").or_insert_with(|| Value::String(now.clone()));
    }
    let bytes = serde_json::to_vec(&value)?;
    if bytes.len() > format::MAX_BYTES {
        return Err(invalid("mascot project is too large"));
    }
    let dir = asset_dir(root, &summary.id)?;
    fs::create_dir_all(&dir)?;
    write_atomic(&dir.join(ASSET_FILE), &bytes)?;

    let existing = get_meta(conn, &summary.id)?;
    match existing {
        Some(_) => {
            conn.execute(
                "UPDATE mascots SET name = ?2, description = ?3, format_version = ?4, width = ?5, height = ?6, \
                 updated_at = ?7 WHERE id = ?1",
                params![
                    summary.id,
                    summary.name,
                    summary.description,
                    summary.format_version,
                    summary.width,
                    summary.height,
                    now
                ],
            )?;
        }
        None => {
            conn.execute(
                &format!("INSERT INTO mascots ({COLS}, asset_path) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, ?9)"),
                params![
                    summary.id,
                    summary.name,
                    summary.description,
                    summary.format_version,
                    summary.width,
                    summary.height,
                    is_sample as i64,
                    now,
                    format!("{}/{}", summary.id, ASSET_FILE)
                ],
            )?;
        }
    }
    get_meta(conn, &summary.id)?.ok_or_else(|| AppError::Other("mascot vanished after save".into()))
}

pub fn delete(conn: &Connection, root: &Path, id: &str) -> AppResult<()> {
    let dir = asset_dir(root, id)?;
    conn.execute("DELETE FROM mascots WHERE id = ?1", [id])?;
    if dir.exists() {
        fs::remove_dir_all(dir)?;
    }
    Ok(())
}

/// Gives a project a fresh identity (used by duplicate and import).
pub fn reidentify(value: &mut Value, name: Option<String>) {
    if let Some(obj) = value.as_object_mut() {
        obj.insert("id".into(), Value::String(validate::new_id()));
        obj.remove("createdAt");
        if let Some(n) = name {
            obj.insert("name".into(), Value::String(n.chars().take(60).collect()));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use serde_json::json;

    #[test]
    fn save_read_duplicate_delete() {
        let dir = std::env::temp_dir().join(format!("tickbit-test-{}", validate::new_id()));
        fs::create_dir_all(&dir).unwrap();
        let db = Db::open_in_memory().unwrap();
        let project = json!({
            "format": "tickbit.mascot", "formatVersion": 1,
            "id": validate::new_id(), "name": "Blob", "width": 8, "height": 8,
            "palette": ["#00000000", "#ff00ff"],
            "layers": [{"id": "body", "name": "Body"}],
            "animations": [{"id": "idle", "name": "Idle", "frames": [{"id": "a", "duration": 100, "cels": {"body": "1*64"}}]}],
            "events": {"idle": "idle"}
        });
        db.with(|c| {
            let meta = save_project(c, &dir, project.clone(), false)?;
            let loaded = read_project(&dir, &meta.id)?;
            assert_eq!(loaded["name"], "Blob");
            let mut copy = loaded.clone();
            reidentify(&mut copy, Some("Blob copy".into()));
            let dup = save_project(c, &dir, copy, false)?;
            assert_ne!(dup.id, meta.id);
            assert_eq!(list(c)?.len(), 2);
            delete(c, &dir, &meta.id)?;
            assert_eq!(list(c)?.len(), 1);
            assert!(read_project(&dir, &meta.id).is_err());
            Ok(())
        })
        .unwrap();
        let _ = fs::remove_dir_all(dir);
    }
}

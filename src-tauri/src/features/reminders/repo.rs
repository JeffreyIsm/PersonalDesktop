use rusqlite::{params, Connection, OptionalExtension, Row};

use super::model::{Alert, AlertSource, Reminder, ReminderInput, ReminderKind};
use crate::core::time::now_utc_string;
use crate::core::validate::new_id;
use crate::error::{AppError, AppResult};

const COLS: &str = "id, title, notes, kind, starts_at, offsets_json, dismissed, created_at, updated_at";

fn map(r: &Row) -> rusqlite::Result<Reminder> {
    let kind: String = r.get(3)?;
    let offsets: String = r.get(5)?;
    Ok(Reminder {
        id: r.get(0)?,
        title: r.get(1)?,
        notes: r.get(2)?,
        kind: ReminderKind::parse(&kind),
        starts_at: r.get(4)?,
        offsets: serde_json::from_str(&offsets).unwrap_or_else(|_| vec![0]),
        dismissed: r.get::<_, i64>(6)? != 0,
        created_at: r.get(7)?,
        updated_at: r.get(8)?,
    })
}

/// Reminders starting at or after `from` (RFC 3339), soonest first.
pub fn starting_after(conn: &Connection, from: &str) -> AppResult<Vec<Reminder>> {
    let mut stmt = conn.prepare(&format!("SELECT {COLS} FROM reminders WHERE starts_at >= ?1 ORDER BY starts_at"))?;
    let rows = stmt.query_map([from], map)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

/// Reminders starting in `[from, to)` (RFC 3339), soonest first.
pub fn starting_between(conn: &Connection, from: &str, to: &str) -> AppResult<Vec<Reminder>> {
    let mut stmt =
        conn.prepare(&format!("SELECT {COLS} FROM reminders WHERE starts_at >= ?1 AND starts_at < ?2 ORDER BY starts_at"))?;
    let rows = stmt.query_map([from, to], map)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn get(conn: &Connection, id: &str) -> AppResult<Reminder> {
    conn.query_row(&format!("SELECT {COLS} FROM reminders WHERE id = ?1"), [id], map)
        .optional()?
        .ok_or_else(|| AppError::NotFound("reminder".into()))
}

pub fn insert(conn: &Connection, input: &ReminderInput) -> AppResult<Reminder> {
    let id = new_id();
    let now = now_utc_string();
    conn.execute(
        &format!("INSERT INTO reminders ({COLS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?7)"),
        params![
            id,
            input.title,
            input.notes,
            input.kind.as_str(),
            input.starts_at,
            serde_json::to_string(&input.offsets)?,
            now
        ],
    )?;
    get(conn, &id)
}

pub fn update(conn: &Connection, id: &str, input: &ReminderInput) -> AppResult<Reminder> {
    let n = conn.execute(
        "UPDATE reminders SET title = ?2, notes = ?3, kind = ?4, starts_at = ?5, offsets_json = ?6, dismissed = 0, \
         updated_at = ?7 WHERE id = ?1",
        params![
            id,
            input.title,
            input.notes,
            input.kind.as_str(),
            input.starts_at,
            serde_json::to_string(&input.offsets)?,
            now_utc_string()
        ],
    )?;
    if n == 0 {
        return Err(AppError::NotFound("reminder".into()));
    }
    get(conn, id)
}

pub fn set_dismissed(conn: &Connection, id: &str, dismissed: bool) -> AppResult<()> {
    conn.execute(
        "UPDATE reminders SET dismissed = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, dismissed as i64, now_utc_string()],
    )?;
    Ok(())
}

pub fn delete(conn: &Connection, id: &str) -> AppResult<()> {
    conn.execute("DELETE FROM reminders WHERE id = ?1", [id])?;
    conn.execute("DELETE FROM alert_snoozes WHERE source = 'reminder' AND source_id = ?1", [id])?;
    Ok(())
}

// ---------- alert bookkeeping ----------

/// Records an alert as fired. Returns false if it had already fired.
pub fn mark_fired(conn: &Connection, key: &str) -> AppResult<bool> {
    let n = conn.execute(
        "INSERT OR IGNORE INTO alert_log (key, fired_at) VALUES (?1, ?2)",
        params![key, now_utc_string()],
    )?;
    Ok(n > 0)
}

pub fn prune_alert_log(conn: &Connection, older_than: &str) -> AppResult<()> {
    conn.execute("DELETE FROM alert_log WHERE fired_at < ?1", [older_than])?;
    Ok(())
}

pub fn snooze(conn: &Connection, alert: &Alert, until: &str) -> AppResult<()> {
    conn.execute(
        "INSERT OR REPLACE INTO alert_snoozes (key, source, source_id, title, body, mascot_event, until) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            alert.key,
            alert.source.as_str(),
            alert.source_id,
            alert.title,
            alert.body,
            alert.mascot_event,
            until
        ],
    )?;
    Ok(())
}

/// Removes and returns snoozes whose time has come.
pub fn take_due_snoozes(conn: &Connection, now: &str) -> AppResult<Vec<(Alert, String)>> {
    let mut stmt = conn.prepare(
        "SELECT key, source, source_id, title, body, mascot_event, until FROM alert_snoozes WHERE until <= ?1",
    )?;
    let rows = stmt
        .query_map([now], |r| {
            let source: String = r.get(1)?;
            Ok((
                Alert {
                    key: r.get(0)?,
                    source: AlertSource::parse(&source),
                    source_id: r.get(2)?,
                    title: r.get(3)?,
                    body: r.get(4)?,
                    mascot_event: r.get(5)?,
                    due_at: r.get(6)?,
                    subject: String::new(),
                },
                r.get::<_, String>(6)?,
            ))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    conn.execute("DELETE FROM alert_snoozes WHERE until <= ?1", [now])?;
    Ok(rows)
}

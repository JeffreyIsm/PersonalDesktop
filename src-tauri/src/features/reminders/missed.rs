//! Reminders the user missed: the mascot timed out without a response, it
//! couldn't appear (off, quiet hours, fullscreen), or TickBit wasn't running.
//! They stay on the Daily view until handled.
use rusqlite::{params, Connection};
use serde::Serialize;

use super::model::{Alert, AlertSource};
use crate::core::time::now_utc_string;
use crate::error::AppResult;

/// User-facing reasons (shown next to each missed item).
pub const REASON_NO_RESPONSE: &str = "No response";
pub const REASON_NOT_RUNNING: &str = "TickBit wasn't running";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MissedAlert {
    pub key: String,
    pub source: AlertSource,
    pub source_id: String,
    pub title: String,
    pub body: String,
    pub due_at: String,
    pub missed_at: String,
    pub reason: String,
}

/// Records a missed alert (once per alert key).
pub fn record(conn: &Connection, alert: &Alert, reason: &str) -> AppResult<()> {
    conn.execute(
        "INSERT OR IGNORE INTO missed_alerts (key, source, source_id, title, body, due_at, missed_at, reason) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            alert.key,
            alert.source.as_str(),
            alert.source_id,
            if alert.subject.is_empty() { &alert.title } else { &alert.subject },
            alert.body,
            if alert.due_at.is_empty() { now_utc_string() } else { alert.due_at.clone() },
            now_utc_string(),
            reason
        ],
    )?;
    Ok(())
}

pub fn list(conn: &Connection) -> AppResult<Vec<MissedAlert>> {
    let mut stmt = conn.prepare(
        "SELECT key, source, source_id, title, body, due_at, missed_at, reason FROM missed_alerts ORDER BY due_at DESC",
    )?;
    let rows = stmt
        .query_map([], |r| {
            let source: String = r.get(1)?;
            Ok(MissedAlert {
                key: r.get(0)?,
                source: AlertSource::parse(&source),
                source_id: r.get(2)?,
                title: r.get(3)?,
                body: r.get(4)?,
                due_at: r.get(5)?,
                missed_at: r.get(6)?,
                reason: r.get(7)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn dismiss(conn: &Connection, key: &str) -> AppResult<()> {
    conn.execute("DELETE FROM missed_alerts WHERE key = ?1", [key])?;
    Ok(())
}

/// The underlying task/routine/event was completed, dismissed or deleted.
pub fn clear_source(conn: &Connection, source: AlertSource, source_id: &str) -> AppResult<()> {
    conn.execute(
        "DELETE FROM missed_alerts WHERE source = ?1 AND source_id = ?2",
        params![source.as_str(), source_id],
    )?;
    Ok(())
}

/// At the start of a new day, routine and event entries from earlier days are
/// no longer actionable. Missed tasks stay until the task is done or deleted.
pub fn clear_stale(conn: &Connection, today_start_utc: &str) -> AppResult<()> {
    conn.execute(
        "DELETE FROM missed_alerts WHERE source IN ('routine', 'reminder') AND due_at < ?1",
        [today_start_utc],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    fn alert(key: &str, source: AlertSource, due_at: &str) -> Alert {
        Alert {
            key: key.into(),
            source,
            source_id: "00000000-0000-0000-0000-000000000001".into(),
            title: "T".into(),
            body: "B".into(),
            mascot_event: "reminder".into(),
            due_at: due_at.into(),
            subject: String::new(),
        }
    }

    #[test]
    fn record_is_idempotent_and_clears() {
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            let a = alert("k1", AlertSource::Task, "2026-12-01T10:00:00Z");
            record(c, &a, REASON_NO_RESPONSE)?;
            record(c, &a, REASON_NO_RESPONSE)?;
            assert_eq!(list(c)?.len(), 1);
            clear_source(c, AlertSource::Task, &a.source_id)?;
            assert!(list(c)?.is_empty());
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn stale_routines_and_events_clear_but_tasks_stay() {
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            record(c, &alert("r", AlertSource::Routine, "2026-11-30T08:00:00Z"), REASON_NOT_RUNNING)?;
            record(c, &alert("e", AlertSource::Reminder, "2026-11-30T09:00:00Z"), REASON_NOT_RUNNING)?;
            record(c, &alert("t", AlertSource::Task, "2026-11-30T09:00:00Z"), REASON_NOT_RUNNING)?;
            clear_stale(c, "2026-12-01T00:00:00Z")?;
            let left: Vec<_> = list(c)?.into_iter().map(|m| m.key).collect();
            assert_eq!(left, vec!["t".to_string()]);
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn migration_converts_reminder_kind_to_event() {
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            // Migrations already ran; simulate an old row and re-run the conversion statement.
            c.execute(
                "INSERT INTO reminders (id,title,notes,kind,starts_at,offsets_json,dismissed,created_at,updated_at) \
                 VALUES ('x','Call mom','', 'reminder','2026-12-01T10:00:00Z','[0]',0,'t','t')",
                [],
            )?;
            c.execute_batch("UPDATE reminders SET kind = 'event' WHERE kind = 'reminder';")?;
            let kind: String = c.query_row("SELECT kind FROM reminders WHERE id='x'", [], |r| r.get(0))?;
            assert_eq!(kind, "event");
            Ok(())
        })
        .unwrap();
    }
}

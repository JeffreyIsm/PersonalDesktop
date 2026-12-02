//! Day history. At midnight (or on the next start, for days TickBit wasn't
//! running) each finished day is written to `day_log`: the routines that were
//! scheduled and whether they were done, and the reminders that were missed.
//! Past days are then read from the log instead of being recomputed from the
//! current routines, so later edits and deletes never rewrite history.
use std::collections::HashMap;

use chrono::{Duration, Local, NaiveDate};
use rusqlite::{params, Connection};
use serde::Serialize;

use crate::core::time::{fmt_date, parse_date, parse_utc};
use crate::error::AppResult;
use crate::features::reminders::{missed, model::AlertSource};
use crate::features::{routines, settings};

/// Last day written to the log, and the first (days before it were never logged).
/// Days in between that TickBit skipped (beyond the catch-up limit) stay empty.
const THROUGH_KEY: &str = "history_logged_through";
const FROM_KEY: &str = "history_logged_from";
/// How far back the very first run fills in, from current routines (best effort).
const FIRST_RUN_BACKFILL_DAYS: i64 = 30;
/// Never fill in more than this many days at once (e.g. after months away).
const MAX_CATCH_UP_DAYS: i64 = 60;

pub const STATUS_DONE: &str = "done";
pub const STATUS_MISSED: &str = "missed";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub date: String,
    pub source: AlertSource,
    pub source_id: String,
    pub title: String,
    pub icon: Option<String>,
    pub color: Option<String>,
    pub time: Option<String>,
    pub status: String,
    pub reason: Option<String>,
}

/// The days covered by the log, if anything has been written yet.
pub fn logged_span(conn: &Connection) -> AppResult<Option<(NaiveDate, NaiveDate)>> {
    let from: Option<String> = settings::repo::get_value(conn, FROM_KEY)?;
    let through: Option<String> = settings::repo::get_value(conn, THROUGH_KEY)?;
    Ok(match (from.as_deref().and_then(parse_date), through.as_deref().and_then(parse_date)) {
        (Some(f), Some(t)) if f <= t => Some((f, t)),
        _ => None,
    })
}

/// Writes every finished day not yet in the log (up to yesterday). Idempotent.
pub fn close_days(conn: &Connection, today: NaiveDate) -> AppResult<()> {
    let yesterday = today - Duration::days(1);
    let span = logged_span(conn)?;
    let first = match span {
        Some((_, through)) => through + Duration::days(1),
        None => today - Duration::days(FIRST_RUN_BACKFILL_DAYS),
    }
    .max(today - Duration::days(MAX_CATCH_UP_DAYS));
    if first <= yesterday {
        let mut day = first;
        while day <= yesterday {
            log_routines(conn, day)?;
            day += Duration::days(1);
        }
        settings::repo::set_value(conn, THROUGH_KEY, &fmt_date(yesterday))?;
        if span.is_none() {
            settings::repo::set_value(conn, FROM_KEY, &fmt_date(first))?;
        }
    }
    absorb_missed(conn)
}

fn log_routines(conn: &Connection, day: NaiveDate) -> AppResult<()> {
    let date = fmt_date(day);
    let completions = routines::repo::completions_since(conn, day)?;
    let mut insert = conn.prepare_cached(
        "INSERT OR IGNORE INTO day_log (date, source, source_id, title, icon, color, time, status)          VALUES (?1, 'routine', ?2, ?3, ?4, ?5, ?6, ?7)",
    )?;
    for r in routines::repo::all(conn)?.into_iter().filter(|r| r.enabled) {
        if day < routines::repo::created_date(&r) || !r.schedule.occurs_on(day) {
            continue;
        }
        let done = completions.get(&r.id).is_some_and(|s| s.contains(&day));
        insert.execute(params![
            date,
            r.id,
            r.title,
            r.icon,
            r.color,
            r.reminder_time,
            if done { STATUS_DONE } else { STATUS_MISSED }
        ])?;
    }
    Ok(())
}

/// Copies missed reminders that belong to already-logged days into the log
/// (they can be recorded after midnight, e.g. "TickBit wasn't running").
/// Safe to call any time; existing entries are left as they are.
pub fn absorb_missed(conn: &Connection) -> AppResult<()> {
    let span = logged_span(conn)?;
    if span.is_none() {
        return Ok(());
    }
    for m in missed::list(conn)? {
        let Some(due) = parse_utc(&m.due_at).map(|d| d.with_timezone(&Local)) else { continue };
        if !is_logged(span, due.date_naive()) {
            continue;
        }
        let date = fmt_date(due.date_naive());
        if m.source == AlertSource::Routine {
            conn.execute(
                "UPDATE day_log SET reason = COALESCE(reason, ?1)                  WHERE date = ?2 AND source = 'routine' AND source_id = ?3 AND status = 'missed'",
                params![m.reason, date, m.source_id],
            )?;
        } else {
            conn.execute(
                "INSERT OR IGNORE INTO day_log (date, source, source_id, title, time, status, reason)                  VALUES (?1, ?2, ?3, ?4, ?5, 'missed', ?6)",
                params![date, m.source.as_str(), m.source_id, m.title, due.format("%H:%M").to_string(), m.reason],
            )?;
        }
    }
    Ok(())
}

/// Log entries between two dates (inclusive), by date then time.
pub fn entries_between(conn: &Connection, from: NaiveDate, to: NaiveDate) -> AppResult<Vec<LogEntry>> {
    let mut stmt = conn.prepare(
        "SELECT date, source, source_id, title, icon, color, time, status, reason FROM day_log \
         WHERE date >= ?1 AND date <= ?2 ORDER BY date, COALESCE(time, '99:99'), title",
    )?;
    let rows = stmt
        .query_map(params![fmt_date(from), fmt_date(to)], |r| {
            let source: String = r.get(1)?;
            Ok(LogEntry {
                date: r.get(0)?,
                source: AlertSource::parse(&source),
                source_id: r.get(2)?,
                title: r.get(3)?,
                icon: r.get(4)?,
                color: r.get(5)?,
                time: r.get(6)?,
                status: r.get(7)?,
                reason: r.get(8)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

/// Routine (total, done) per logged date in the range.
pub fn routine_totals(conn: &Connection, from: NaiveDate, to: NaiveDate) -> AppResult<HashMap<String, (u32, u32)>> {
    let mut out = HashMap::new();
    for e in entries_between(conn, from, to)?.into_iter().filter(|e| e.source == AlertSource::Routine) {
        let t = out.entry(e.date).or_insert((0, 0));
        t.0 += 1;
        if e.status == STATUS_DONE {
            t.1 += 1;
        }
    }
    Ok(out)
}

/// Keeps a logged day in step when a past routine is ticked or unticked later.
pub fn sync_routine(conn: &Connection, routine_id: &str, date: &str, completed: bool) -> AppResult<()> {
    conn.execute(
        "UPDATE day_log SET status = ?1, reason = CASE WHEN ?1 = 'done' THEN NULL ELSE reason END \
         WHERE date = ?2 AND source = 'routine' AND source_id = ?3",
        params![if completed { STATUS_DONE } else { STATUS_MISSED }, date, routine_id],
    )?;
    Ok(())
}

/// True when `day` is covered by the log (so the log, not the schedule, is the truth).
pub fn is_logged(span: Option<(NaiveDate, NaiveDate)>, day: NaiveDate) -> bool {
    span.is_some_and(|(f, t)| day >= f && day <= t)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use crate::features::reminders::model::Alert;
    use crate::features::routines::{model::RoutineInput, schedule::Schedule};

    fn add_routine(c: &Connection, title: &str) -> routines::model::Routine {
        let r = routines::repo::insert(
            c,
            &RoutineInput {
                title: title.into(),
                description: String::new(),
                icon: "book-open".into(),
                color: "#9ece6a".into(),
                schedule: Schedule::Daily,
                reminder_time: Some("08:00".into()),
                enabled: true,
                mascot_message: None,
            },
        )
        .unwrap();
        // Pretend it was created well in the past so earlier days count.
        c.execute("UPDATE routines SET created_at = '2020-01-01T00:00:00Z' WHERE id = ?1", [&r.id]).unwrap();
        r
    }

    #[test]
    fn logs_finished_days_and_survives_edits() {
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            let today = Local::now().date_naive();
            let yesterday = today - Duration::days(1);
            let read = add_routine(c, "Read");
            routines::repo::set_completion(c, &read.id, &fmt_date(yesterday), true)?;

            close_days(c, today)?;
            let span = logged_span(c)?.unwrap();
            assert_eq!(span, (today - Duration::days(FIRST_RUN_BACKFILL_DAYS), yesterday));
            let y = entries_between(c, yesterday, yesterday)?;
            assert_eq!(y.len(), 1);
            assert_eq!(y[0].status, STATUS_DONE);

            // Deleting the routine keeps its history; closing again adds nothing.
            routines::repo::delete(c, &read.id)?;
            close_days(c, today)?;
            assert_eq!(entries_between(c, yesterday, yesterday)?.len(), 1);
            let totals = routine_totals(c, today - Duration::days(3), yesterday)?;
            assert_eq!(totals.get(&fmt_date(today - Duration::days(2))), Some(&(1, 0)));
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn records_missed_reasons_and_syncs_late_ticks() {
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            let today = Local::now().date_naive();
            let yesterday = today - Duration::days(1);
            let r = add_routine(c, "Stretch");
            let due = crate::core::time::local_at(yesterday, chrono::NaiveTime::from_hms_opt(8, 0, 0).unwrap())
                .unwrap()
                .with_timezone(&chrono::Utc)
                .to_rfc3339();
            let alert = |source: AlertSource, id: &str, title: &str| Alert {
                key: format!("{id}:{due}"),
                source,
                source_id: id.into(),
                title: title.into(),
                body: String::new(),
                mascot_event: "reminder".into(),
                due_at: due.clone(),
                subject: title.into(),
            };
            missed::record(c, &alert(AlertSource::Routine, &r.id, "Stretch"), "Quiet hours")?;
            missed::record(c, &alert(AlertSource::Reminder, "evt-1", "Dentist"), missed::REASON_NOT_RUNNING)?;

            close_days(c, today)?;
            let y = entries_between(c, yesterday, yesterday)?;
            let stretch = y.iter().find(|e| e.source == AlertSource::Routine).unwrap();
            assert_eq!(stretch.reason.as_deref(), Some("Quiet hours"));
            let dentist = y.iter().find(|e| e.source == AlertSource::Reminder).unwrap();
            assert_eq!(dentist.title, "Dentist");

            sync_routine(c, &r.id, &fmt_date(yesterday), true)?;
            let y = entries_between(c, yesterday, yesterday)?;
            let stretch = y.iter().find(|e| e.source == AlertSource::Routine).unwrap();
            assert_eq!(stretch.status, STATUS_DONE);
            assert!(stretch.reason.is_none());
            Ok(())
        })
        .unwrap();
    }
}

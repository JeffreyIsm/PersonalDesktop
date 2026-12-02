//! The Calendar view: a read model over tasks, events and routine occurrences
//! for a range of local dates (a month grid is at most 6 weeks). Finished days
//! come from history (`features::history`); today and later from schedules.
use chrono::{Duration, Local, NaiveDate};
use rusqlite::Connection;
use serde::Serialize;
use tauri::State;

use crate::core::time::{fmt_date, parse_date, parse_utc, utc_day_start};
use crate::error::{AppError, AppResult};
use crate::features::history;
use crate::features::reminders::{missed, model::{AlertSource, Reminder}};
use crate::features::tasks::model::Task;
use crate::features::{reminders, routines, tasks};
use crate::state::AppState;

/// Longest range one request may cover (6 weeks plus slack).
pub const MAX_RANGE_DAYS: i64 = 62;

/// One scheduled day of a routine.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineOccurrence {
    pub routine_id: String,
    pub title: String,
    pub icon: String,
    pub color: String,
    pub date: String,
    pub time: Option<String>,
    pub completed: bool,
    /// Why its reminder was missed, when known.
    pub reason: Option<String>,
}

/// A task or event reminder that was missed on a given day.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MissedEntry {
    pub date: String,
    pub source: AlertSource,
    pub source_id: String,
    pub title: String,
    pub time: Option<String>,
    pub reason: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarRange {
    pub from: String,
    pub to: String,
    /// Tasks due in the range, open or completed.
    pub tasks: Vec<Task>,
    /// Events starting in the range, including dismissed ones.
    pub events: Vec<Reminder>,
    /// Routine occurrences, by date then time (from history for finished days).
    pub routines: Vec<RoutineOccurrence>,
    /// Missed task and event reminders.
    pub missed: Vec<MissedEntry>,
}

/// Everything shown on the calendar between `from` and `to` (inclusive).
pub fn range(conn: &Connection, from: NaiveDate, to: NaiveDate) -> AppResult<CalendarRange> {
    let (from_s, to_s) = (fmt_date(from), fmt_date(to));
    let tasks = tasks::repo::tasks_due_between(conn, &from_s, &to_s)?;
    let events = reminders::repo::starting_between(conn, &utc_day_start(from), &utc_day_start(to + Duration::days(1)))?;

    let span = history::logged_span(conn)?;
    let mut occurrences = Vec::new();
    let mut missed_entries = Vec::new();

    // Finished days: exactly what was recorded at the time.
    for e in history::entries_between(conn, from, to)? {
        if e.source == AlertSource::Routine {
            occurrences.push(RoutineOccurrence {
                routine_id: e.source_id,
                title: e.title,
                icon: e.icon.unwrap_or_else(|| "circle".into()),
                color: e.color.unwrap_or_else(|| "#9ece6a".into()),
                date: e.date,
                time: e.time,
                completed: e.status == history::STATUS_DONE,
                reason: e.reason,
            });
        } else {
            missed_entries.push(MissedEntry {
                date: e.date,
                source: e.source,
                source_id: e.source_id,
                title: e.title,
                time: e.time,
                reason: e.reason,
            });
        }
    }

    // Days not in history yet (today, the future, before history began): from schedules.
    let completions = routines::repo::completions_since(conn, from)?;
    for r in routines::repo::all(conn)?.into_iter().filter(|r| r.enabled) {
        let mut day = from.max(routines::repo::created_date(&r));
        while day <= to {
            if !history::is_logged(span, day) && r.schedule.occurs_on(day) {
                occurrences.push(RoutineOccurrence {
                    routine_id: r.id.clone(),
                    title: r.title.clone(),
                    icon: r.icon.clone(),
                    color: r.color.clone(),
                    date: fmt_date(day),
                    time: r.reminder_time.clone(),
                    completed: completions.get(&r.id).is_some_and(|s| s.contains(&day)),
                    reason: None,
                });
            }
            day += Duration::days(1);
        }
    }

    // Reminders missed on days not in history yet (normally just today).
    for m in missed::list(conn)? {
        let Some(due) = parse_utc(&m.due_at).map(|d| d.with_timezone(&Local)) else { continue };
        let day = due.date_naive();
        if day < from || day > to || history::is_logged(span, day) {
            continue;
        }
        let date = fmt_date(day);
        if m.source == AlertSource::Routine {
            if let Some(o) = occurrences.iter_mut().find(|o| o.routine_id == m.source_id && o.date == date) {
                o.reason.get_or_insert(m.reason);
            }
        } else if !missed_entries.iter().any(|x| x.date == date && x.source == m.source && x.source_id == m.source_id) {
            missed_entries.push(MissedEntry {
                date,
                source: m.source,
                source_id: m.source_id,
                title: m.title,
                time: Some(due.format("%H:%M").to_string()),
                reason: Some(m.reason),
            });
        }
    }

    occurrences.sort_by(|a, b| {
        (a.date.as_str(), a.time.as_deref().unwrap_or("99:99")).cmp(&(b.date.as_str(), b.time.as_deref().unwrap_or("99:99")))
    });
    missed_entries.sort_by(|a, b| (a.date.as_str(), a.time.as_deref()).cmp(&(b.date.as_str(), b.time.as_deref())));

    Ok(CalendarRange { from: from_s, to: to_s, tasks, events, routines: occurrences, missed: missed_entries })
}

fn parse_range(from: &str, to: &str) -> AppResult<(NaiveDate, NaiveDate)> {
    let (Some(f), Some(t)) = (parse_date(from), parse_date(to)) else {
        return Err(AppError::Validation("Dates must look like YYYY-MM-DD.".into()));
    };
    if t < f || (t - f).num_days() >= MAX_RANGE_DAYS {
        return Err(AppError::Validation(format!("Pick a range of 1 to {MAX_RANGE_DAYS} days.")));
    }
    Ok((f, t))
}

#[tauri::command]
pub fn calendar_range(state: State<AppState>, from: String, to: String) -> AppResult<CalendarRange> {
    let (f, t) = parse_range(&from, &to)?;
    state.db.with(|c| range(c, f, t))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use crate::features::routines::{model::RoutineInput, schedule::Schedule};

    #[test]
    fn rejects_bad_ranges() {
        assert!(parse_range("2026-12-01", "2026-12-31").is_ok());
        assert!(parse_range("2026-12-31", "2026-12-01").is_err());
        assert!(parse_range("2026-12-01", "2027-03-01").is_err());
        assert!(parse_range("12/01/2026", "2026-12-31").is_err());
    }

    #[test]
    fn routine_occurrences_follow_schedule_and_completions() {
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            let r = routines::repo::insert(
                c,
                &RoutineInput {
                    title: "Stretch".into(),
                    description: String::new(),
                    icon: "dumbbell".into(),
                    color: "#9ece6a".into(),
                    schedule: Schedule::Daily,
                    reminder_time: Some("08:00".into()),
                    enabled: true,
                    mascot_message: None,
                },
            )?;
            // Created today, so only today onwards appears.
            let today = chrono::Local::now().date_naive();
            routines::repo::set_completion(c, &r.id, &fmt_date(today), true)?;
            let out = range(c, today - Duration::days(3), today + Duration::days(2))?;
            assert_eq!(out.routines.len(), 3);
            assert!(out.routines[0].completed);
            assert!(!out.routines[1].completed);
            Ok(())
        })
        .unwrap();
    }
}

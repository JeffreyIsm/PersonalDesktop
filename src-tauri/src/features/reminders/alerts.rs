//! Computes which alerts fire in a time window. Pure with respect to time
//! (the window is passed in) so it is unit-testable; the scheduler uses it both
//! for "due right now" and for finding alerts missed while TickBit wasn't running.
use chrono::{DateTime, Duration, Local, NaiveDate, SecondsFormat, Utc};
use rusqlite::Connection;

use super::model::{Alert, AlertSource};
use super::repo as reminders;
use crate::core::time::{fmt_date, local_at, parse_date, parse_time, parse_utc};
use crate::error::AppResult;
use crate::features::{routines, tasks};

/// Alerts are delivered up to this long after their fire time (e.g. right after
/// waking from sleep). Anything older is recorded as missed instead.
pub const GRACE_MINUTES: i64 = 15;

fn rfc3339(t: DateTime<Utc>) -> String {
    t.to_rfc3339_opts(SecondsFormat::Secs, true)
}

pub fn describe_offset(minutes: i64) -> String {
    match minutes {
        0 => "now".into(),
        m if m < 60 => format!("in {m} minute{}", if m == 1 { "" } else { "s" }),
        m if m % 60 == 0 && m < 1440 => {
            let h = m / 60;
            format!("in {h} hour{}", if h == 1 { "" } else { "s" })
        }
        m if m % 1440 == 0 => {
            let d = m / 1440;
            format!("in {d} day{}", if d == 1 { "" } else { "s" })
        }
        m => format!("in {}h {}m", m / 60, m % 60),
    }
}

/// Alerts whose fire time is within the grace window ending at `now`.
pub fn due_alerts(conn: &Connection, now: DateTime<Utc>) -> AppResult<Vec<Alert>> {
    alerts_between(conn, now - Duration::minutes(GRACE_MINUTES), now)
}

/// Every alert whose fire time falls in `(from, to]`. Does not de-duplicate;
/// callers use `repo::mark_fired`.
pub fn alerts_between(conn: &Connection, from: DateTime<Utc>, to: DateTime<Utc>) -> AppResult<Vec<Alert>> {
    let mut out = Vec::new();
    if to <= from {
        return Ok(out);
    }
    let in_window = |t: DateTime<Utc>| t > from && t <= to;

    // Events: one alert per configured offset before the start.
    for r in reminders::starting_after(conn, &rfc3339(from))? {
        if r.dismissed {
            continue;
        }
        let Some(start) = parse_utc(&r.starts_at) else { continue };
        for &off in &r.offsets {
            if in_window(start - Duration::minutes(off)) {
                out.push(Alert {
                    key: format!("rem:{}:{}:{}", r.id, r.starts_at, off),
                    source: AlertSource::Reminder,
                    source_id: r.id.clone(),
                    title: "Upcoming event".into(),
                    body: if off == 0 { format!("{} is starting now", r.title) } else { format!("{} {}", r.title, describe_offset(off)) },
                    mascot_event: "eventUpcoming".into(),
                    due_at: r.starts_at.clone(),
                    subject: r.title.clone(),
                });
            }
        }
    }

    // Routines: each scheduled, not-yet-completed day in the window.
    let first_day = from.with_timezone(&Local).date_naive();
    let last_day = to.with_timezone(&Local).date_naive();
    let completions = routines::repo::completions_since(conn, first_day)?;
    for r in routines::repo::all(conn)?.into_iter().filter(|r| r.enabled) {
        let Some(time) = r.reminder_time.as_deref().and_then(parse_time) else { continue };
        let created = parse_utc(&r.created_at).map(|d| d.with_timezone(&Local).date_naive()).unwrap_or(NaiveDate::MIN);
        let mut day = first_day.max(created);
        while day <= last_day {
            let done = completions.get(&r.id).is_some_and(|s| s.contains(&day));
            if r.schedule.occurs_on(day) && !done {
                if let Some(fire_at) = local_at(day, time).map(|t| t.with_timezone(&Utc)) {
                    if in_window(fire_at) {
                        out.push(Alert {
                            key: format!("rout:{}:{}", r.id, fmt_date(day)),
                            source: AlertSource::Routine,
                            source_id: r.id.clone(),
                            title: r.title.clone(),
                            body: r.mascot_message.clone().unwrap_or_else(|| format!("Time for {}!", r.title)),
                            mascot_event: "routineDue".into(),
                            due_at: rfc3339(fire_at),
                            subject: r.title.clone(),
                        });
                    }
                }
            }
            day += Duration::days(1);
        }
    }

    // Open tasks with a due time and a reminder offset.
    let horizon = fmt_date(last_day + Duration::days(8));
    for t in tasks::repo::tasks_due_by(conn, &horizon)? {
        if t.completed_at.is_some() {
            continue;
        }
        let (Some(date), Some(time), Some(off)) = (
            t.due_date.as_deref().and_then(parse_date),
            t.due_time.as_deref().and_then(parse_time),
            t.remind_offset_minutes,
        ) else {
            continue;
        };
        let Some(due) = local_at(date, time).map(|d| d.with_timezone(&Utc)) else { continue };
        if in_window(due - Duration::minutes(off)) {
            out.push(Alert {
                key: format!("task:{}:{}T{}:{}", t.id, fmt_date(date), time.format("%H:%M"), off),
                source: AlertSource::Task,
                source_id: t.id.clone(),
                title: "Task due".into(),
                body: if off == 0 { format!("{} is due now", t.title) } else { format!("{} is due {}", t.title, describe_offset(off)) },
                mascot_event: "taskDue".into(),
                due_at: rfc3339(due),
                subject: t.title.clone(),
            });
        }
    }

    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use crate::features::reminders::model::{ReminderInput, ReminderKind};
    use crate::features::routines::{model::RoutineInput, schedule::Schedule};

    #[test]
    fn event_fires_once_within_grace() {
        let db = Db::open_in_memory().unwrap();
        let now = Utc::now();
        let start = now + Duration::minutes(5);
        db.with(|c| {
            reminders::insert(
                c,
                &ReminderInput {
                    title: "Meeting".into(),
                    notes: String::new(),
                    kind: ReminderKind::Event,
                    starts_at: rfc3339(start),
                    offsets: vec![5, 0],
                }
                .validated()?,
            )?;
            let due = due_alerts(c, now + Duration::seconds(1))?;
            assert_eq!(due.len(), 1);
            assert_eq!(due[0].body, "Meeting in 5 minutes");
            assert!(reminders::mark_fired(c, &due[0].key)?);
            assert!(!reminders::mark_fired(c, &due[0].key)?);
            assert!(due_alerts(c, now + Duration::hours(2))?.is_empty());
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn finds_routine_alerts_across_a_gap() {
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            routines::repo::insert(
                c,
                &RoutineInput {
                    title: "Read".into(),
                    description: String::new(),
                    icon: "book-open".into(),
                    color: "#9ece6a".into(),
                    schedule: Schedule::Daily,
                    reminder_time: Some("00:00".into()),
                    enabled: true,
                    mascot_message: None,
                },
            )?;
            // A window covering ~3 local midnights finds an alert per scheduled day
            // (only days on/after the routine was created count, so look forward).
            let now = Utc::now();
            let found = alerts_between(c, now, now + Duration::hours(72))?;
            assert!(found.len() >= 2 && found.len() <= 3, "found {}", found.len());
            assert!(found.iter().all(|a| a.source == AlertSource::Routine));
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn empty_or_reversed_window_finds_nothing() {
        let db = Db::open_in_memory().unwrap();
        let now = Utc::now();
        db.with(|c| {
            assert!(alerts_between(c, now, now)?.is_empty());
            assert!(alerts_between(c, now, now - Duration::hours(1))?.is_empty());
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn offsets_are_described() {
        assert_eq!(describe_offset(5), "in 5 minutes");
        assert_eq!(describe_offset(60), "in 1 hour");
        assert_eq!(describe_offset(1440), "in 1 day");
        assert_eq!(describe_offset(90), "in 1h 30m");
    }
}

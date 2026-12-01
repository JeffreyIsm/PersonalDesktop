//! Computes which alerts are due at a given instant. Pure with respect to time
//! (`now` is injected) so it can be unit-tested; the scheduler calls it on a timer.
use chrono::{DateTime, Duration, Local, Utc};
use rusqlite::Connection;

use super::model::{Alert, AlertSource, ReminderKind};
use super::repo as reminders;
use crate::core::time::{fmt_date, local_at, parse_date, parse_time, parse_utc};
use crate::error::AppResult;
use crate::features::{routines, tasks};

/// Alerts are only delivered within this window after their fire time, so a
/// machine that was asleep for hours doesn't unleash a backlog.
pub const GRACE_MINUTES: i64 = 15;

fn within_grace(now: DateTime<Utc>, fire_at: DateTime<Utc>) -> bool {
    now >= fire_at && now < fire_at + Duration::minutes(GRACE_MINUTES)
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

/// Every alert whose fire time is within the grace window at `now`.
/// Does not de-duplicate; callers use `repo::mark_fired`.
pub fn due_alerts(conn: &Connection, now: DateTime<Utc>) -> AppResult<Vec<Alert>> {
    let mut out = Vec::new();
    let local_now = now.with_timezone(&Local);
    let today = local_now.date_naive();

    // Standalone reminders and events.
    let window_start = (now - Duration::days(1)).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    for r in reminders::starting_after(conn, &window_start)? {
        if r.dismissed {
            continue;
        }
        let Some(start) = parse_utc(&r.starts_at) else { continue };
        for &off in &r.offsets {
            let fire_at = start - Duration::minutes(off);
            if within_grace(now, fire_at) {
                let body = match r.kind {
                    ReminderKind::Event if off == 0 => format!("{} is starting now", r.title),
                    ReminderKind::Event => format!("{} {}", r.title, describe_offset(off)),
                    ReminderKind::Reminder if off == 0 => r.title.clone(),
                    ReminderKind::Reminder => format!("{} {}", r.title, describe_offset(off)),
                };
                out.push(Alert {
                    key: format!("rem:{}:{}:{}", r.id, r.starts_at, off),
                    source: AlertSource::Reminder,
                    source_id: r.id.clone(),
                    title: if r.kind == ReminderKind::Event { "Upcoming event".into() } else { "Reminder".into() },
                    body,
                    mascot_event: if r.kind == ReminderKind::Event { "eventUpcoming".into() } else { "reminder".into() },
                });
            }
        }
    }

    // Routines with a reminder time, scheduled today and not yet completed.
    let views = routines::repo::views(conn, today)?;
    for v in views {
        let r = &v.routine;
        if !r.enabled || !v.scheduled_today || v.completed_today {
            continue;
        }
        let Some(t) = r.reminder_time.as_deref().and_then(parse_time) else { continue };
        let Some(fire_at) = local_at(today, t) else { continue };
        if within_grace(now, fire_at.with_timezone(&Utc)) {
            out.push(Alert {
                key: format!("rout:{}:{}", r.id, fmt_date(today)),
                source: AlertSource::Routine,
                source_id: r.id.clone(),
                title: r.title.clone(),
                body: r.mascot_message.clone().unwrap_or_else(|| format!("Time for {}!", r.title)),
                mascot_event: "routineDue".into(),
            });
        }
    }

    // Open tasks with a due time and reminder offset.
    let horizon = fmt_date(today + Duration::days(8));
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
        let Some(due) = local_at(date, time) else { continue };
        let fire_at = due.with_timezone(&Utc) - Duration::minutes(off);
        if within_grace(now, fire_at) {
            out.push(Alert {
                key: format!("task:{}:{}T{}:{}", t.id, fmt_date(date), time.format("%H:%M"), off),
                source: AlertSource::Task,
                source_id: t.id.clone(),
                title: "Task due".into(),
                body: if off == 0 { format!("{} is due now", t.title) } else { format!("{} is due {}", t.title, describe_offset(off)) },
                mascot_event: "taskDue".into(),
            });
        }
    }

    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use crate::features::reminders::model::ReminderInput;

    #[test]
    fn reminder_fires_once_within_grace() {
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
                    starts_at: start.to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
                    offsets: vec![5, 0],
                }
                .validated()?,
            )?;
            let due = due_alerts(c, now + Duration::seconds(1))?;
            assert_eq!(due.len(), 1);
            assert_eq!(due[0].body, "Meeting in 5 minutes");
            assert!(reminders::mark_fired(c, &due[0].key)?);
            assert!(!reminders::mark_fired(c, &due[0].key)?);
            // Long after the grace window nothing fires.
            assert!(due_alerts(c, now + Duration::hours(2))?.is_empty());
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

use std::collections::{HashMap, HashSet};

use chrono::{Duration, NaiveDate};
use rusqlite::{params, Connection, OptionalExtension, Row};

use super::model::{DayProgress, HistoryDay, Routine, RoutineInput, RoutineView};
use super::schedule::{streak, Schedule};
use crate::core::time::{fmt_date, now_utc_string, parse_date, parse_utc};
use crate::core::validate::new_id;
use crate::error::{AppError, AppResult};

const COLS: &str = "id, title, description, icon, color, schedule_json, reminder_time, enabled, mascot_message, \
                    sort_order, created_at, updated_at";

fn map(r: &Row) -> rusqlite::Result<Routine> {
    let schedule_json: String = r.get(5)?;
    Ok(Routine {
        id: r.get(0)?,
        title: r.get(1)?,
        description: r.get(2)?,
        icon: r.get(3)?,
        color: r.get(4)?,
        schedule: serde_json::from_str(&schedule_json).unwrap_or(Schedule::Daily),
        reminder_time: r.get(6)?,
        enabled: r.get::<_, i64>(7)? != 0,
        mascot_message: r.get(8)?,
        sort_order: r.get(9)?,
        created_at: r.get(10)?,
        updated_at: r.get(11)?,
    })
}

pub fn all(conn: &Connection) -> AppResult<Vec<Routine>> {
    let mut stmt = conn.prepare(&format!("SELECT {COLS} FROM routines ORDER BY sort_order"))?;
    let rows = stmt.query_map([], map)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn get(conn: &Connection, id: &str) -> AppResult<Routine> {
    conn.query_row(&format!("SELECT {COLS} FROM routines WHERE id = ?1"), [id], map)
        .optional()?
        .ok_or_else(|| AppError::NotFound("routine".into()))
}

pub fn insert(conn: &Connection, input: &RoutineInput) -> AppResult<Routine> {
    let id = new_id();
    let now = now_utc_string();
    let order: i64 = conn.query_row("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM routines", [], |r| r.get(0))?;
    conn.execute(
        &format!("INSERT INTO routines ({COLS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)"),
        params![
            id,
            input.title,
            input.description,
            input.icon,
            input.color,
            serde_json::to_string(&input.schedule)?,
            input.reminder_time,
            input.enabled as i64,
            input.mascot_message,
            order,
            now
        ],
    )?;
    get(conn, &id)
}

pub fn update(conn: &Connection, id: &str, input: &RoutineInput) -> AppResult<Routine> {
    let n = conn.execute(
        "UPDATE routines SET title = ?2, description = ?3, icon = ?4, color = ?5, schedule_json = ?6, \
         reminder_time = ?7, enabled = ?8, mascot_message = ?9, updated_at = ?10 WHERE id = ?1",
        params![
            id,
            input.title,
            input.description,
            input.icon,
            input.color,
            serde_json::to_string(&input.schedule)?,
            input.reminder_time,
            input.enabled as i64,
            input.mascot_message,
            now_utc_string()
        ],
    )?;
    if n == 0 {
        return Err(AppError::NotFound("routine".into()));
    }
    get(conn, id)
}

pub fn set_enabled(conn: &Connection, id: &str, enabled: bool) -> AppResult<Routine> {
    conn.execute(
        "UPDATE routines SET enabled = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, enabled as i64, now_utc_string()],
    )?;
    get(conn, id)
}

pub fn delete(conn: &Connection, id: &str) -> AppResult<()> {
    conn.execute("DELETE FROM routines WHERE id = ?1", [id])?;
    Ok(())
}

pub fn reorder(conn: &Connection, ids: &[String]) -> AppResult<()> {
    for (i, id) in ids.iter().enumerate() {
        conn.execute("UPDATE routines SET sort_order = ?2 WHERE id = ?1", params![id, i as i64])?;
    }
    Ok(())
}

pub fn set_completion(conn: &Connection, id: &str, date: &str, completed: bool) -> AppResult<()> {
    get(conn, id)?;
    if completed {
        conn.execute(
            "INSERT OR IGNORE INTO routine_completions (routine_id, date, completed_at) VALUES (?1, ?2, ?3)",
            params![id, date, now_utc_string()],
        )?;
    } else {
        conn.execute("DELETE FROM routine_completions WHERE routine_id = ?1 AND date = ?2", params![id, date])?;
    }
    Ok(())
}

/// Completion dates per routine since `from` (inclusive).
pub fn completions_since(conn: &Connection, from: NaiveDate) -> AppResult<HashMap<String, HashSet<NaiveDate>>> {
    let mut stmt = conn.prepare("SELECT routine_id, date FROM routine_completions WHERE date >= ?1")?;
    let mut out: HashMap<String, HashSet<NaiveDate>> = HashMap::new();
    let rows = stmt.query_map([fmt_date(from)], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    for row in rows {
        let (id, date) = row?;
        if let Some(d) = parse_date(&date) {
            out.entry(id).or_default().insert(d);
        }
    }
    Ok(out)
}

/// The local date a routine was created (it never occurs before that).
pub(crate) fn created_date(r: &Routine) -> NaiveDate {
    parse_utc(&r.created_at)
        .map(|d| d.with_timezone(&chrono::Local).date_naive())
        .unwrap_or(NaiveDate::MIN)
}

pub fn views(conn: &Connection, today: NaiveDate) -> AppResult<Vec<RoutineView>> {
    let routines = all(conn)?;
    let completions = completions_since(conn, today - Duration::days(400))?;
    let empty = HashSet::new();
    Ok(routines
        .into_iter()
        .map(|r| {
            let done = completions.get(&r.id).unwrap_or(&empty);
            let since = created_date(&r);
            let scheduled_today = r.schedule.occurs_on(today);
            let completed_today = done.contains(&today);
            let next_from = if completed_today || !scheduled_today { today + Duration::days(1) } else { today };
            let mut scheduled = 0u32;
            let mut hit = 0u32;
            for i in 0..30 {
                let d = today - Duration::days(i);
                if d < since {
                    break;
                }
                if r.schedule.occurs_on(d) && !(d == today && !done.contains(&d)) {
                    scheduled += 1;
                    if done.contains(&d) {
                        hit += 1;
                    }
                }
            }
            RoutineView {
                scheduled_today,
                completed_today,
                next_date: r.schedule.next_on_or_after(next_from).map(fmt_date),
                streak: streak(&r.schedule, done, today, since),
                completion_rate: if scheduled == 0 { 0.0 } else { f64::from(hit) / f64::from(scheduled) },
                routine: r,
            }
        })
        .collect())
}

pub fn history(conn: &Connection, id: &str, today: NaiveDate, days: i64) -> AppResult<Vec<HistoryDay>> {
    let r = get(conn, id)?;
    let from = today - Duration::days(days - 1);
    let done = completions_since(conn, from)?.remove(id).unwrap_or_default();
    Ok((0..days)
        .map(|i| {
            let d = from + Duration::days(i);
            HistoryDay { date: fmt_date(d), scheduled: r.schedule.occurs_on(d), completed: done.contains(&d) }
        })
        .collect())
}

/// Per-day routine progress for the last `days` days (enabled routines only).
pub fn progress(conn: &Connection, today: NaiveDate, days: i64) -> AppResult<Vec<DayProgress>> {
    let routines: Vec<_> = all(conn)?.into_iter().filter(|r| r.enabled).collect();
    let from = today - Duration::days(days - 1);
    let completions = completions_since(conn, from)?;
    Ok((0..days)
        .map(|i| {
            let d = from + Duration::days(i);
            let mut total = 0;
            let mut done = 0;
            for r in &routines {
                if d >= created_date(r) && r.schedule.occurs_on(d) {
                    total += 1;
                    if completions.get(&r.id).is_some_and(|s| s.contains(&d)) {
                        done += 1;
                    }
                }
            }
            DayProgress { date: fmt_date(d), total, done }
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    #[test]
    fn completion_resets_on_next_day() {
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            let r = insert(
                c,
                &RoutineInput {
                    title: "LeetCode".into(),
                    description: String::new(),
                    icon: "code".into(),
                    color: "#7aa2f7".into(),
                    schedule: Schedule::Daily,
                    reminder_time: Some("20:00".into()),
                    enabled: true,
                    mascot_message: Some("Time for LeetCode!".into()),
                },
            )?;
            let today = chrono::Local::now().date_naive();
            set_completion(c, &r.id, &fmt_date(today), true)?;
            let v = views(c, today)?;
            assert!(v[0].completed_today);
            assert_eq!(v[0].streak, 1);
            // Tomorrow the routine is open again, streak carries over.
            let v2 = views(c, today + Duration::days(1))?;
            assert!(!v2[0].completed_today);
            assert!(v2[0].scheduled_today);
            assert_eq!(v2[0].streak, 1);
            let p = progress(c, today, 3)?;
            assert_eq!(p.last().unwrap().done, 1);
            Ok(())
        })
        .unwrap();
    }
}

//! The Daily view: an aggregate read model over tasks, routines and reminders.
use chrono::{Duration, Local, Utc};
use serde::Serialize;
use tauri::State;

use crate::core::time::{fmt_date, local_at, parse_utc};
use crate::error::AppResult;
use crate::features::reminders::missed::MissedAlert;
use crate::features::reminders::model::Reminder;
use crate::features::routines::model::{DayProgress, RoutineView};
use crate::features::tasks::model::Task;
use crate::features::{reminders, routines, tasks};
use crate::state::AppState;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyOverview {
    pub date: String,
    /// Open tasks due today or overdue, plus tasks completed today.
    pub tasks: Vec<Task>,
    pub routines: Vec<RoutineView>,
    /// Events from now through the end of tomorrow (not dismissed).
    pub events: Vec<Reminder>,
    /// Reminders the user missed, newest first.
    pub missed: Vec<MissedAlert>,
    pub week: Vec<DayProgress>,
}

#[tauri::command]
pub fn daily_overview(state: State<AppState>) -> AppResult<DailyOverview> {
    let today = Local::now().date_naive();
    let today_s = fmt_date(today);
    state.db.with(|c| {
        let tasks = tasks::repo::tasks_due_by(c, &today_s)?
            .into_iter()
            .filter(|t| match &t.completed_at {
                None => true,
                Some(done) => parse_utc(done).is_some_and(|d| d.with_timezone(&Local).date_naive() == today),
            })
            .collect();
        let routines = routines::repo::views(c, today)?
            .into_iter()
            .filter(|v| v.routine.enabled && v.scheduled_today)
            .collect();
        let now = Utc::now();
        let from = (now - Duration::hours(2)).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
        let until = local_at(today + Duration::days(2), chrono::NaiveTime::MIN)
            .map(|t| t.with_timezone(&Utc))
            .unwrap_or(now + Duration::days(2));
        let events = reminders::repo::starting_after(c, &from)?
            .into_iter()
            .filter(|r| !r.dismissed && parse_utc(&r.starts_at).is_some_and(|s| s < until))
            .take(20)
            .collect();
        let missed = reminders::missed::list(c)?;
        let week = routines::repo::progress(c, today, 7)?;
        Ok(DailyOverview { date: today_s.clone(), tasks, routines, events, missed, week })
    })
}

//! The Daily view: an aggregate read model over tasks, routines and reminders.
use chrono::{Duration, Local};
use serde::Serialize;
use tauri::State;

use crate::core::time::{fmt_date, parse_date, parse_utc, utc_day_start};
use crate::error::AppResult;
use crate::features::reminders::missed::MissedAlert;
use crate::features::reminders::model::Reminder;
use crate::features::routines::model::{DayProgress, RoutineView};
use crate::features::tasks::model::Task;
use crate::features::{history, reminders, routines, tasks};
use crate::state::AppState;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyOverview {
    pub date: String,
    /// Open tasks due today or overdue, plus tasks completed today.
    pub tasks: Vec<Task>,
    pub routines: Vec<RoutineView>,
    /// Today's events, including ones already past (not dismissed).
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
        let events = reminders::repo::starting_between(c, &utc_day_start(today), &utc_day_start(today + Duration::days(1)))?
            .into_iter()
            .filter(|r| !r.dismissed)
            .collect();
        let missed = reminders::missed::list(c)?;
        // Finished days use what history recorded; today is live.
        let mut week = routines::repo::progress(c, today, 7)?;
        let span = history::logged_span(c)?;
        let logged = history::routine_totals(c, today - Duration::days(6), today)?;
        for d in &mut week {
            if parse_date(&d.date).is_some_and(|day| history::is_logged(span, day)) {
                let (total, done) = logged.get(&d.date).copied().unwrap_or((0, 0));
                d.total = total;
                d.done = done;
            }
        }
        Ok(DailyOverview { date: today_s.clone(), tasks, routines, events, missed, week })
    })
}

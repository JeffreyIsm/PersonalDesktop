//! First-run content so the app is useful immediately.
use chrono::Local;

use crate::core::time::fmt_date;
use crate::db::Db;
use crate::error::AppResult;
use crate::features::routines::{model::RoutineInput, repo as routines_repo, schedule::Schedule};
use crate::features::settings::repo as settings_repo;
use crate::features::tasks::{model::TaskInput, repo as tasks_repo};

const SEEDED_KEY: &str = "seeded_v1";

pub fn run(db: &Db) -> AppResult<()> {
    db.tx(|c| {
        if settings_repo::get_value::<bool>(c, SEEDED_KEY)?.unwrap_or(false) {
            return Ok(());
        }
        let lists = tasks_repo::seed_default_lists(c)?;
        let today = fmt_date(Local::now().date_naive());
        let personal = &lists[0].id;
        for (title, notes, priority) in [
            ("Create your own mascot in the Studio", "Open Mascots → New mascot. Draw frames, then map animations to events.", 2),
            ("Set up your routines", "Edit the sample routines or add your own with reminder times.", 1),
        ] {
            tasks_repo::insert_task(
                c,
                &TaskInput {
                    list_id: personal.clone(),
                    title: title.into(),
                    notes: notes.into(),
                    priority,
                    due_date: Some(today.clone()),
                    due_time: None,
                    remind_offset_minutes: None,
                    checklist: vec![],
                },
            )?;
        }
        let routines = [
            ("Workout", "dumbbell", "#f7768e", Schedule::Weekdays { days: vec![1, 3, 5] }, "18:00", "Workout time! Let's move!"),
            ("LeetCode", "code", "#7aa2f7", Schedule::Daily, "20:00", "Time for LeetCode!"),
            ("Chinese study", "languages", "#e0af68", Schedule::Daily, "21:00", "你好! Time for Chinese practice."),
            ("Reading", "book-open", "#9ece6a", Schedule::Daily, "22:00", "Wind down with a few pages?"),
        ];
        for (title, icon, color, schedule, time, message) in routines {
            routines_repo::insert(
                c,
                &RoutineInput {
                    title: title.into(),
                    description: String::new(),
                    icon: icon.into(),
                    color: color.into(),
                    schedule,
                    reminder_time: Some(time.into()),
                    enabled: true,
                    mascot_message: Some(message.into()),
                },
            )?;
        }
        settings_repo::set_value(c, SEEDED_KEY, &true)?;
        Ok(())
    })
}

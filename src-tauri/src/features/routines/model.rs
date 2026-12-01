use serde::{Deserialize, Serialize};

use super::schedule::Schedule;
use crate::core::validate;
use crate::error::AppResult;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Routine {
    pub id: String,
    pub title: String,
    pub description: String,
    pub icon: String,
    pub color: String,
    pub schedule: Schedule,
    pub reminder_time: Option<String>,
    pub enabled: bool,
    pub mascot_message: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

/// Routine enriched with today's status for the UI.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineView {
    #[serde(flatten)]
    pub routine: Routine,
    pub scheduled_today: bool,
    pub completed_today: bool,
    pub next_date: Option<String>,
    pub streak: u32,
    /// Share of scheduled occurrences completed over the last 30 days (0..1).
    pub completion_rate: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryDay {
    pub date: String,
    pub scheduled: bool,
    pub completed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayProgress {
    pub date: String,
    pub total: u32,
    pub done: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutineInput {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_icon")]
    pub icon: String,
    pub color: String,
    pub schedule: Schedule,
    #[serde(default)]
    pub reminder_time: Option<String>,
    #[serde(default = "yes")]
    pub enabled: bool,
    #[serde(default)]
    pub mascot_message: Option<String>,
}

fn default_icon() -> String {
    "repeat".into()
}
fn yes() -> bool {
    true
}

impl RoutineInput {
    pub fn validated(mut self) -> AppResult<Self> {
        self.title = validate::text(&self.title, "Title", 120)?;
        self.description = validate::optional_text(&self.description, "Description", 2000)?;
        validate::icon(&self.icon)?;
        validate::color(&self.color)?;
        self.schedule.validate()?;
        self.reminder_time = self.reminder_time.filter(|t| !t.is_empty());
        if let Some(t) = &self.reminder_time {
            validate::time(t)?;
        }
        self.mascot_message = match self.mascot_message.map(|m| m.trim().to_string()) {
            Some(m) if !m.is_empty() => Some(validate::text(&m, "Mascot message", 200)?),
            _ => None,
        };
        if let Schedule::Weekdays { days } = &mut self.schedule {
            days.sort_unstable();
            days.dedup();
        }
        Ok(self)
    }
}

use serde::{Deserialize, Serialize};

use crate::core::validate;
use crate::error::{invalid, AppResult};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ReminderKind {
    Reminder,
    Event,
}

impl ReminderKind {
    pub fn as_str(self) -> &'static str {
        match self {
            ReminderKind::Reminder => "reminder",
            ReminderKind::Event => "event",
        }
    }
    pub fn parse(s: &str) -> Self {
        if s == "event" {
            ReminderKind::Event
        } else {
            ReminderKind::Reminder
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reminder {
    pub id: String,
    pub title: String,
    pub notes: String,
    pub kind: ReminderKind,
    /// RFC 3339 UTC timestamp.
    pub starts_at: String,
    /// Minutes before `starts_at` at which to alert (0 = at start).
    pub offsets: Vec<i64>,
    pub dismissed: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderInput {
    pub title: String,
    #[serde(default)]
    pub notes: String,
    pub kind: ReminderKind,
    pub starts_at: String,
    #[serde(default)]
    pub offsets: Vec<i64>,
}

impl ReminderInput {
    pub fn validated(mut self) -> AppResult<Self> {
        // One-off to-dos belong in Tasks; this feature is for events now.
        self.kind = ReminderKind::Event;
        self.title = validate::text(&self.title, "Title", 200)?;
        self.notes = validate::optional_text(&self.notes, "Notes", 2000)?;
        validate::utc(&self.starts_at)?;
        if self.offsets.is_empty() {
            self.offsets = vec![0];
        }
        if self.offsets.len() > 6 {
            return Err(invalid("at most 6 reminder offsets"));
        }
        if self.offsets.iter().any(|o| !(0..=10_080).contains(o)) {
            return Err(invalid("offsets must be between 0 and 10080 minutes"));
        }
        self.offsets.sort_unstable_by(|a, b| b.cmp(a));
        self.offsets.dedup();
        Ok(self)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AlertSource {
    Task,
    Routine,
    Reminder,
}

impl AlertSource {
    pub fn as_str(self) -> &'static str {
        match self {
            AlertSource::Task => "task",
            AlertSource::Routine => "routine",
            AlertSource::Reminder => "reminder",
        }
    }
    pub fn parse(s: &str) -> Self {
        match s {
            "task" => AlertSource::Task,
            "routine" => AlertSource::Routine,
            _ => AlertSource::Reminder,
        }
    }
}

/// Something that needs the user's attention right now.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Alert {
    pub key: String,
    pub source: AlertSource,
    pub source_id: String,
    pub title: String,
    pub body: String,
    /// Mascot event key used to pick the animation, e.g. `routineDue`.
    pub mascot_event: String,
    /// When the thing is due (UTC, RFC 3339). Used for missed-reminder display.
    #[serde(default)]
    pub due_at: String,
    /// The task/routine/event's own name (e.g. "Team meeting").
    #[serde(default)]
    pub subject: String,
}

use serde::{Deserialize, Serialize};

use crate::core::validate;
use crate::error::{invalid, AppResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskList {
    pub id: String,
    pub name: String,
    pub color: String,
    pub icon: String,
    pub sort_order: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListInput {
    pub name: String,
    pub color: String,
    #[serde(default = "default_list_icon")]
    pub icon: String,
}

fn default_list_icon() -> String {
    "list".into()
}

impl ListInput {
    pub fn validated(mut self) -> AppResult<Self> {
        self.name = validate::text(&self.name, "List name", 60)?;
        validate::color(&self.color)?;
        validate::icon(&self.icon)?;
        Ok(self)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChecklistItem {
    pub id: String,
    pub text: String,
    pub done: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub list_id: String,
    pub title: String,
    pub notes: String,
    /// 0 = none, 1 = low, 2 = medium, 3 = high
    pub priority: i64,
    pub due_date: Option<String>,
    pub due_time: Option<String>,
    pub remind_offset_minutes: Option<i64>,
    pub checklist: Vec<ChecklistItem>,
    pub completed_at: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInput {
    pub list_id: String,
    pub title: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub priority: i64,
    #[serde(default)]
    pub due_date: Option<String>,
    #[serde(default)]
    pub due_time: Option<String>,
    #[serde(default)]
    pub remind_offset_minutes: Option<i64>,
    #[serde(default)]
    pub checklist: Vec<ChecklistItem>,
}

impl TaskInput {
    pub fn validated(mut self) -> AppResult<Self> {
        validate::id(&self.list_id)?;
        self.title = validate::text(&self.title, "Title", 300)?;
        self.notes = validate::optional_text(&self.notes, "Notes", 5000)?;
        if !(0..=3).contains(&self.priority) {
            return Err(invalid("priority must be between 0 and 3"));
        }
        self.due_date = self.due_date.filter(|d| !d.is_empty());
        self.due_time = self.due_time.filter(|t| !t.is_empty());
        if let Some(d) = &self.due_date {
            validate::date(d)?;
        }
        if let Some(t) = &self.due_time {
            validate::time(t)?;
            if self.due_date.is_none() {
                return Err(invalid("a due time requires a due date"));
            }
        }
        if let Some(off) = self.remind_offset_minutes {
            if !(0..=10_080).contains(&off) {
                return Err(invalid("reminder offset must be between 0 and 10080 minutes"));
            }
        }
        if self.due_time.is_none() {
            self.remind_offset_minutes = None;
        }
        if self.checklist.len() > 100 {
            return Err(invalid("too many checklist items"));
        }
        for item in &mut self.checklist {
            item.text = validate::text(&item.text, "Checklist item", 300)?;
            if item.id.is_empty() || item.id.len() > 64 {
                item.id = validate::new_id();
            }
        }
        Ok(self)
    }
}

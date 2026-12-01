//! Application settings. Every field has a default, so adding new settings in
//! future versions never breaks existing stored JSON.
use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::core::validate;
use crate::error::{invalid, AppResult};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub theme: String,
    pub accent: String,
    pub window_opacity: f64,
    pub always_on_top: bool,
    pub close_to_tray: bool,
    pub launch_at_startup: bool,
    pub start_minimized: bool,
    pub global_shortcut: String,
    pub default_event_offsets: Vec<i64>,
    pub snooze_minutes: i64,
    pub mascot: MascotSettings,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".into(),
            accent: "apricot".into(),
            window_opacity: 0.96,
            always_on_top: false,
            close_to_tray: true,
            launch_at_startup: false,
            start_minimized: false,
            global_shortcut: "CommandOrControl+Alt+Space".into(),
            default_event_offsets: vec![5],
            snooze_minutes: 10,
            mascot: MascotSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct MascotSettings {
    pub enabled: bool,
    pub active_mascot_id: Option<String>,
    /// Integer pixel scale for the desktop sprite.
    pub scale: u32,
    /// `bottom-right` | `bottom-left` | `top-right` | `top-left` | `random` (new corner each visit)
    pub position: String,
    /// `primary` | `cursor` | monitor index as string ("0", "1", ...)
    pub monitor: String,
    pub offset_x: i32,
    pub offset_y: i32,
    /// How long an appearance stays before leaving on its own.
    pub display_seconds: u32,
    pub avoid_fullscreen: bool,
    pub quiet_hours_enabled: bool,
    pub quiet_start: String,
    pub quiet_end: String,
    pub scheduled: ScheduledAppearances,
    pub random: RandomAppearances,
    pub sound: SoundSettings,
}

impl Default for MascotSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            active_mascot_id: None,
            scale: 4,
            position: "bottom-right".into(),
            monitor: "primary".into(),
            offset_x: 24,
            offset_y: 24,
            display_seconds: 12,
            avoid_fullscreen: true,
            quiet_hours_enabled: true,
            quiet_start: "23:00".into(),
            quiet_end: "07:30".into(),
            scheduled: ScheduledAppearances::default(),
            random: RandomAppearances::default(),
            sound: SoundSettings::default(),
        }
    }
}

/// Chiptune sound effects played by the mascot overlay.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SoundSettings {
    pub enabled: bool,
    /// 0.0 – 1.0
    pub volume: f64,
    /// Random visits are silent by default so they never startle you.
    pub random_visits: bool,
    pub clicks: bool,
    /// Sound id per moment (`visit`, `reminder`, `celebrate`, `click`, `dismiss`); "none" = silent.
    pub picks: BTreeMap<String, String>,
}

pub const SOUND_SLOTS: &[&str] = &["visit", "reminder", "celebrate", "click", "dismiss"];

impl Default for SoundSettings {
    fn default() -> Self {
        let picks = [("visit", "blip"), ("reminder", "ding-ding"), ("celebrate", "fanfare"), ("click", "boop"), ("dismiss", "drop")]
            .into_iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        Self { enabled: true, volume: 0.5, random_visits: false, clicks: true, picks }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct ScheduledAppearances {
    /// The mascot appears for routines, timed tasks, events and reminders.
    pub enabled: bool,
    pub celebrate_completions: bool,
}

impl Default for ScheduledAppearances {
    fn default() -> Self {
        Self { enabled: true, celebrate_completions: true }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct RandomAppearances {
    pub enabled: bool,
    pub min_minutes_between: u32,
    pub max_per_day: u32,
    pub active_start: String,
    pub active_end: String,
    /// After the user dismisses a random visit, stay away this long.
    pub cooldown_after_dismiss_minutes: u32,
    /// Sometimes mention unfinished routines/tasks instead of a random line.
    pub mention_unfinished: bool,
    /// Lines the mascot picks from at random (anything: reminders, jokes, facts…).
    pub messages: Vec<String>,
}

impl Default for RandomAppearances {
    fn default() -> Self {
        Self {
            enabled: true,
            min_minutes_between: 90,
            max_per_day: 4,
            active_start: "09:00".into(),
            active_end: "21:00".into(),
            cooldown_after_dismiss_minutes: 120,
            mention_unfinished: true,
            messages: vec![
                "Posture check! Shoulders down, back straight.".into(),
                "Have you had some water lately?".into(),
                "Look away from the screen for 20 seconds.".into(),
                "Progress, not perfection.".into(),
                "Fun fact: honey never spoils.".into(),
                "What's one small thing you can finish right now?".into(),
                "Stretch break? Your back will thank you.".into(),
                "Tiny habits add up to big things.".into(),
            ],
        }
    }
}

const POSITIONS: &[&str] = &["bottom-right", "bottom-left", "top-right", "top-left", "random"];
const THEMES: &[&str] = &["dark", "light", "system"];

impl AppSettings {
    pub fn validated(mut self) -> AppResult<Self> {
        if !THEMES.contains(&self.theme.as_str()) {
            return Err(invalid("invalid theme"));
        }
        validate::icon(&self.accent)?;
        self.window_opacity = self.window_opacity.clamp(0.5, 1.0);
        if self.global_shortcut.len() > 64 {
            return Err(invalid("shortcut too long"));
        }
        self.snooze_minutes = self.snooze_minutes.clamp(1, 240);
        self.default_event_offsets.retain(|o| (0..=10_080).contains(o));
        self.default_event_offsets.truncate(6);

        let m = &mut self.mascot;
        if let Some(id) = &m.active_mascot_id {
            validate::id(id)?;
        }
        m.scale = m.scale.clamp(1, 10);
        if !POSITIONS.contains(&m.position.as_str()) {
            return Err(invalid("invalid mascot position"));
        }
        if m.monitor != "primary" && m.monitor != "cursor" && m.monitor.parse::<u32>().is_err() {
            return Err(invalid("invalid monitor"));
        }
        m.offset_x = m.offset_x.clamp(0, 2000);
        m.offset_y = m.offset_y.clamp(0, 2000);
        m.display_seconds = m.display_seconds.clamp(3, 120);
        validate::time(&m.quiet_start)?;
        validate::time(&m.quiet_end)?;
        let r = &mut m.random;
        r.min_minutes_between = r.min_minutes_between.clamp(5, 24 * 60);
        r.max_per_day = r.max_per_day.clamp(1, 200);
        r.cooldown_after_dismiss_minutes = r.cooldown_after_dismiss_minutes.clamp(0, 24 * 60);
        validate::time(&r.active_start)?;
        validate::time(&r.active_end)?;
        r.messages = r
            .messages
            .iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .take(200)
            .collect();
        if r.messages.iter().any(|s| s.chars().count() > 200) {
            return Err(invalid("messages must be under 200 characters"));
        }
        m.sound.volume = m.sound.volume.clamp(0.0, 1.0);
        // Only known moments, and sound ids that are short slugs (the frontend owns the library).
        m.sound.picks.retain(|slot, id| {
            SOUND_SLOTS.contains(&slot.as_str())
                && !id.is_empty()
                && id.len() <= 32
                && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        });
        Ok(self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_fields_take_defaults() {
        let s: AppSettings = serde_json::from_str(r#"{"theme":"light","mascot":{"scale":3}}"#).unwrap();
        assert_eq!(s.theme, "light");
        assert_eq!(s.mascot.scale, 3);
        assert_eq!(s.mascot.position, "bottom-right");
        assert!(s.mascot.random.enabled);
    }

    #[test]
    fn validation_clamps() {
        let mut s = AppSettings::default();
        s.window_opacity = 0.1;
        s.mascot.scale = 99;
        let v = s.validated().unwrap();
        assert_eq!(v.window_opacity, 0.5);
        assert_eq!(v.mascot.scale, 10);
    }
}

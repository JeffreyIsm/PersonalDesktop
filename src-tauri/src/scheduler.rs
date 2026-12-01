//! Background scheduler. Runs for the whole life of the process (including when
//! the main window is hidden in the tray) and drives notifications and mascot
//! appearances. Reminders stop when the app is fully quit; see README.
use std::time::Duration;

use chrono::{Local, Utc};
use tauri::{AppHandle, Emitter, Manager};

use crate::core::events::{data_changed, Domain, ALERT_FIRED, DAY_CHANGED};
use crate::core::time::{fmt_date, in_time_range, local_at, parse_time, parse_utc};
use crate::error::AppResult;
use crate::features::reminders::{alerts, commands as reminders_commands, missed, model::Alert, repo as reminders_repo};
use crate::features::{routines, settings, tasks};
use crate::platform::overlay::{self, Appearance, AppearanceKind};
use crate::state::AppState;

const TICK: Duration = Duration::from_secs(20);
const LAST_TICK_KEY: &str = "scheduler_last_tick";
/// Don't report reminders missed more than this long ago.
const MAX_CATCH_UP_HOURS: i64 = 24;

pub fn start(app: AppHandle) {
    std::thread::Builder::new()
        .name("tickbit-scheduler".into())
        .spawn(move || {
            std::thread::sleep(Duration::from_secs(4));
            let mut last_day = Local::now().date_naive();
            clear_stale_missed(&app);
            let mut ticks: u64 = 0;
            loop {
                let today = Local::now().date_naive();
                if today != last_day {
                    last_day = today;
                    clear_stale_missed(&app);
                    let _ = app.emit(DAY_CHANGED, fmt_date(today));
                    data_changed(&app, Domain::Routines);
                    data_changed(&app, Domain::Tasks);
                    crate::platform::updater::check_in_background(&app);
                }
                if let Err(e) = tick(&app) {
                    log::error!("scheduler tick failed: {e}");
                }
                if ticks % 180 == 0 {
                    let cutoff = (Utc::now() - chrono::Duration::days(14)).to_rfc3339();
                    let _ = app.state::<AppState>().db.with(|c| reminders_repo::prune_alert_log(c, &cutoff));
                }
                ticks += 1;
                std::thread::sleep(TICK);
            }
        })
        .expect("failed to start scheduler thread");
}

fn tick(app: &AppHandle) -> AppResult<()> {
    let state = app.state::<AppState>();
    let now = Utc::now();
    let now_s = now.to_rfc3339_opts(chrono::SecondsFormat::Secs, true);

    let (fired, missed_any) = state.db.tx(|c| {
        let mut out = Vec::new();
        for alert in alerts::due_alerts(c, now)? {
            if reminders_repo::mark_fired(c, &alert.key)? {
                out.push(alert);
            }
        }
        for (alert, until) in reminders_repo::take_due_snoozes(c, &now_s)? {
            if reminders_repo::mark_fired(c, &format!("snz:{}:{}", alert.key, until))? {
                out.push(alert);
            }
        }
        // Reminders whose time came while TickBit wasn't running (closed, or the
        // PC was asleep): too late to show, so they're recorded as missed.
        let mut missed_any = false;
        let last = settings::repo::get_value::<String>(c, LAST_TICK_KEY)?.and_then(|s| parse_utc(&s));
        if let Some(last) = last {
            let from = last.max(now - chrono::Duration::hours(MAX_CATCH_UP_HOURS));
            let to = now - chrono::Duration::minutes(alerts::GRACE_MINUTES);
            for alert in alerts::alerts_between(c, from, to)? {
                if reminders_repo::mark_fired(c, &alert.key)? {
                    missed::record(c, &alert, missed::REASON_NOT_RUNNING)?;
                    missed_any = true;
                }
            }
        }
        settings::repo::set_value(c, LAST_TICK_KEY, &now_s)?;
        Ok((out, missed_any))
    })?;

    if missed_any {
        data_changed(app, Domain::Reminders);
    }
    for alert in fired {
        deliver(app, &alert);
    }

    maybe_random_visit(app)?;
    Ok(())
}

/// Reminders are delivered by the mascot (plus an in-app toast if the window is open).
fn deliver(app: &AppHandle, alert: &Alert) {
    log::info!("alert: {} — {}", alert.title, alert.body);
    let _ = app.emit(ALERT_FIRED, alert);
    let appearance =
        Appearance::new(&alert.mascot_event, alert.body.clone(), Some(alert.clone())).kind(AppearanceKind::Scheduled);
    if let Some(reason) = overlay::request(app, appearance) {
        reminders_commands::record_missed(app, alert, reason);
    }
}

/// Routine and event entries from earlier days are no longer actionable.
fn clear_stale_missed(app: &AppHandle) {
    let today = Local::now().date_naive();
    let Some(start) = local_at(today, chrono::NaiveTime::MIN) else { return };
    let start = start.with_timezone(&Utc).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    if let Err(e) = app.state::<AppState>().db.with(|c| missed::clear_stale(c, &start)) {
        log::warn!("could not clear old missed reminders: {e}");
    }
    data_changed(app, Domain::Reminders);
}

/// Occasional, unobtrusive visits. Never during quiet hours, fullscreen apps,
/// outside active hours, more often than allowed, or right after a dismissal.
fn maybe_random_visit(app: &AppHandle) -> AppResult<()> {
    let state = app.state::<AppState>();
    let s = state.db.with(settings::repo::load)?;
    let r = &s.mascot.random;
    if !s.mascot.enabled || !r.enabled || state.overlay.is_visible() || state.overlay.random_cooling_down() {
        return Ok(());
    }
    let (Some(start), Some(end)) = (parse_time(&r.active_start), parse_time(&r.active_end)) else { return Ok(()) };
    if !in_time_range(Local::now().time(), start, end) {
        return Ok(());
    }
    if state.overlay.random_count_today() >= r.max_per_day {
        return Ok(());
    }
    if state.overlay.minutes_since_last().is_some_and(|m| m < u64::from(r.min_minutes_between)) {
        return Ok(());
    }
    // Once eligible, appear at a random moment (~10 min on average) rather than on the dot.
    if fastrand::u32(..30) != 0 {
        return Ok(());
    }
    let message = compose_random_message(app, r.mention_unfinished, &r.messages)?;
    let (event, text) = message;
    let _ = overlay::request(app, Appearance::new(event, text, None).kind(AppearanceKind::Random));
    Ok(())
}

fn compose_random_message(app: &AppHandle, mention_unfinished: bool, messages: &[String]) -> AppResult<(&'static str, String)> {
    let state = app.state::<AppState>();
    if mention_unfinished && fastrand::bool() {
        let today = Local::now().date_naive();
        let (open_routines, open_tasks) = state.db.with(|c| {
            let routines: Vec<String> = routines::repo::views(c, today)?
                .into_iter()
                .filter(|v| v.routine.enabled && v.scheduled_today && !v.completed_today)
                .map(|v| v.routine.title)
                .collect();
            let tasks = tasks::repo::tasks_due_by(c, &fmt_date(today))?
                .into_iter()
                .filter(|t| t.completed_at.is_none())
                .count();
            Ok((routines, tasks))
        })?;
        if let Some(first) = open_routines.first() {
            let more = open_routines.len() - 1;
            let text = if more == 0 {
                format!("{first} is still waiting for you today. You've got this!")
            } else {
                format!("{first} and {more} more routine{} are still open today.", if more == 1 { "" } else { "s" })
            };
            return Ok(("reminder", text));
        }
        if open_tasks > 0 {
            return Ok((
                "reminder",
                format!("{open_tasks} task{} due today. One at a time!", if open_tasks == 1 { " is" } else { "s are" }),
            ));
        }
    }
    let text = if messages.is_empty() {
        "Just checking in. You're doing great!".to_string()
    } else {
        messages[fastrand::usize(..messages.len())].clone()
    };
    Ok(("random", text))
}

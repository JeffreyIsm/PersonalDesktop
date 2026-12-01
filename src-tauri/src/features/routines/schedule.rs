//! Recurrence rules for routines. Pure logic, fully unit-tested.
use std::collections::HashSet;

use chrono::{Datelike, Duration, NaiveDate};
use serde::{Deserialize, Serialize};

use crate::error::{invalid, AppResult};

/// Weekdays use ISO numbering: 1 = Monday … 7 = Sunday.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Schedule {
    Daily,
    Weekly { weekday: u32 },
    Weekdays { days: Vec<u32> },
    Interval { every_days: u32, start_date: NaiveDate },
    Monthly { day: u32 },
}

const SEARCH_DAYS: i64 = 400;

impl Schedule {
    pub fn validate(&self) -> AppResult<()> {
        match self {
            Schedule::Daily => Ok(()),
            Schedule::Weekly { weekday } if (1..=7).contains(weekday) => Ok(()),
            Schedule::Weekdays { days } if !days.is_empty() && days.iter().all(|d| (1..=7).contains(d)) => Ok(()),
            Schedule::Interval { every_days, .. } if (1..=365).contains(every_days) => Ok(()),
            Schedule::Monthly { day } if (1..=31).contains(day) => Ok(()),
            _ => Err(invalid("invalid schedule")),
        }
    }

    pub fn occurs_on(&self, date: NaiveDate) -> bool {
        let wd = date.weekday().number_from_monday();
        match self {
            Schedule::Daily => true,
            Schedule::Weekly { weekday } => wd == *weekday,
            Schedule::Weekdays { days } => days.contains(&wd),
            Schedule::Interval { every_days, start_date } => {
                let diff = (date - *start_date).num_days();
                diff >= 0 && diff % i64::from(*every_days) == 0
            }
            Schedule::Monthly { day } => {
                // Days beyond the month's length clamp to its last day (e.g. 31 → Feb 28).
                let last = last_day_of_month(date);
                date.day() == (*day).min(last)
            }
        }
    }

    pub fn next_on_or_after(&self, from: NaiveDate) -> Option<NaiveDate> {
        (0..SEARCH_DAYS).map(|i| from + Duration::days(i)).find(|d| self.occurs_on(*d))
    }
}

fn last_day_of_month(date: NaiveDate) -> u32 {
    let (y, m) = (date.year(), date.month());
    let first_next = if m == 12 {
        NaiveDate::from_ymd_opt(y + 1, 1, 1)
    } else {
        NaiveDate::from_ymd_opt(y, m + 1, 1)
    };
    first_next.map(|d| (d - Duration::days(1)).day()).unwrap_or(28)
}

/// Consecutive completed occurrences ending today (or at the last occurrence before
/// today if today's is still open). Stops at `since` (routine creation date).
pub fn streak(schedule: &Schedule, completed: &HashSet<NaiveDate>, today: NaiveDate, since: NaiveDate) -> u32 {
    let mut count = 0;
    let mut day = today;
    for _ in 0..SEARCH_DAYS {
        if day < since {
            break;
        }
        if schedule.occurs_on(day) {
            if completed.contains(&day) {
                count += 1;
            } else if day != today {
                break;
            }
        }
        day -= Duration::days(1);
    }
    count
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }

    #[test]
    fn weekly_and_weekdays() {
        // 2026-12-01 is a Tuesday.
        let tue = d("2026-12-01");
        assert!(Schedule::Weekly { weekday: 2 }.occurs_on(tue));
        assert!(!Schedule::Weekly { weekday: 1 }.occurs_on(tue));
        let mwf = Schedule::Weekdays { days: vec![1, 3, 5] };
        assert!(!mwf.occurs_on(tue));
        assert_eq!(mwf.next_on_or_after(tue), Some(d("2026-12-02")));
    }

    #[test]
    fn interval_schedule() {
        let s = Schedule::Interval { every_days: 3, start_date: d("2026-12-01") };
        assert!(s.occurs_on(d("2026-12-01")));
        assert!(!s.occurs_on(d("2026-12-02")));
        assert!(s.occurs_on(d("2026-12-04")));
        assert!(!s.occurs_on(d("2026-11-28")));
    }

    #[test]
    fn monthly_clamps_to_month_end() {
        let s = Schedule::Monthly { day: 31 };
        assert!(s.occurs_on(d("2027-02-28")));
        assert!(s.occurs_on(d("2026-12-31")));
        assert!(!s.occurs_on(d("2026-12-30")));
    }

    #[test]
    fn streak_counts_and_breaks() {
        let s = Schedule::Daily;
        let today = d("2026-12-10");
        let done: HashSet<_> = ["2026-12-07", "2026-12-08", "2026-12-09"].iter().map(|x| d(x)).collect();
        // today not done yet: streak continues from yesterday
        assert_eq!(streak(&s, &done, today, d("2026-01-01")), 3);
        let mut with_today = done.clone();
        with_today.insert(today);
        assert_eq!(streak(&s, &with_today, today, d("2026-01-01")), 4);
        let gap: HashSet<_> = ["2026-12-09", "2026-12-07"].iter().map(|x| d(x)).collect();
        assert_eq!(streak(&s, &gap, today, d("2026-01-01")), 1);
    }

    #[test]
    fn streak_skips_unscheduled_days() {
        let mwf = Schedule::Weekdays { days: vec![1, 3, 5] };
        // Mon 2026-11-30, Wed 12-02, Fri 12-04; today Sat 12-05
        let done: HashSet<_> = ["2026-11-30", "2026-12-02", "2026-12-04"].iter().map(|x| d(x)).collect();
        assert_eq!(streak(&mwf, &done, d("2026-12-05"), d("2026-01-01")), 3);
    }

    #[test]
    fn serde_shape() {
        let s: Schedule = serde_json::from_str(r#"{"kind":"interval","everyDays":2,"startDate":"2026-12-01"}"#).unwrap();
        assert_eq!(s, Schedule::Interval { every_days: 2, start_date: d("2026-12-01") });
        assert!(Schedule::Weekdays { days: vec![] }.validate().is_err());
    }
}

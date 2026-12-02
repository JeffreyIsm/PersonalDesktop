use chrono::{DateTime, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc};

pub const DATE_FMT: &str = "%Y-%m-%d";
pub const TIME_FMT: &str = "%H:%M";

pub fn now_utc_string() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

pub fn parse_date(s: &str) -> Option<NaiveDate> {
    NaiveDate::parse_from_str(s, DATE_FMT).ok()
}

pub fn parse_time(s: &str) -> Option<NaiveTime> {
    NaiveTime::parse_from_str(s, TIME_FMT).ok()
}

pub fn parse_utc(s: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(s).ok().map(|d| d.with_timezone(&Utc))
}

pub fn fmt_date(d: NaiveDate) -> String {
    d.format(DATE_FMT).to_string()
}

/// Converts a local wall-clock date + time to a local DateTime, resolving DST gaps.
pub fn local_at(date: NaiveDate, time: NaiveTime) -> Option<DateTime<Local>> {
    Local.from_local_datetime(&NaiveDateTime::new(date, time)).earliest()
}

/// The instant local `day` begins, as an RFC 3339 UTC string (for range queries).
pub fn utc_day_start(day: NaiveDate) -> String {
    local_at(day, NaiveTime::MIN)
        .map(|t| t.with_timezone(&Utc))
        .unwrap_or_else(|| day.and_time(NaiveTime::MIN).and_utc())
        .to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

/// True if `t` falls inside [start, end), where the range may wrap past midnight.
pub fn in_time_range(t: NaiveTime, start: NaiveTime, end: NaiveTime) -> bool {
    if start == end {
        return false;
    }
    if start < end {
        t >= start && t < end
    } else {
        t >= start || t < end
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(s: &str) -> NaiveTime {
        parse_time(s).unwrap()
    }

    #[test]
    fn time_range_same_day() {
        assert!(in_time_range(t("10:00"), t("09:00"), t("21:00")));
        assert!(!in_time_range(t("21:00"), t("09:00"), t("21:00")));
        assert!(!in_time_range(t("08:59"), t("09:00"), t("21:00")));
    }

    #[test]
    fn time_range_overnight() {
        assert!(in_time_range(t("23:30"), t("22:00"), t("08:00")));
        assert!(in_time_range(t("07:59"), t("22:00"), t("08:00")));
        assert!(!in_time_range(t("12:00"), t("22:00"), t("08:00")));
    }

    #[test]
    fn empty_range_never_matches() {
        assert!(!in_time_range(t("12:00"), t("12:00"), t("12:00")));
    }
}

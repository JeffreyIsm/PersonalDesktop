//! Input validation helpers used by every feature before touching the database.
use crate::core::time::{parse_date, parse_time, parse_utc};
use crate::error::{invalid, AppResult};

pub fn text(value: &str, field: &str, max: usize) -> AppResult<String> {
    let v = value.trim();
    if v.is_empty() {
        return Err(invalid(format!("{field} cannot be empty")));
    }
    if v.chars().count() > max {
        return Err(invalid(format!("{field} is too long (max {max} characters)")));
    }
    Ok(v.to_string())
}

pub fn optional_text(value: &str, field: &str, max: usize) -> AppResult<String> {
    if value.chars().count() > max {
        return Err(invalid(format!("{field} is too long (max {max} characters)")));
    }
    Ok(value.to_string())
}

pub fn id(value: &str) -> AppResult<()> {
    uuid::Uuid::parse_str(value).map(|_| ()).map_err(|_| invalid("invalid id"))
}

pub fn date(value: &str) -> AppResult<()> {
    parse_date(value).map(|_| ()).ok_or_else(|| invalid(format!("invalid date '{value}'")))
}

pub fn time(value: &str) -> AppResult<()> {
    parse_time(value).map(|_| ()).ok_or_else(|| invalid(format!("invalid time '{value}'")))
}

pub fn utc(value: &str) -> AppResult<()> {
    parse_utc(value).map(|_| ()).ok_or_else(|| invalid(format!("invalid timestamp '{value}'")))
}

/// Accepts `#rgb`, `#rrggbb` and `#rrggbbaa`.
pub fn color(value: &str) -> AppResult<()> {
    let ok = value.starts_with('#')
        && matches!(value.len(), 4 | 7 | 9)
        && value[1..].chars().all(|c| c.is_ascii_hexdigit());
    if ok {
        Ok(())
    } else {
        Err(invalid(format!("invalid color '{value}'")))
    }
}

pub fn icon(value: &str) -> AppResult<()> {
    let ok = !value.is_empty()
        && value.len() <= 40
        && value.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if ok {
        Ok(())
    } else {
        Err(invalid("invalid icon name"))
    }
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_colors() {
        assert!(color("#fff").is_ok());
        assert!(color("#a1b2c3").is_ok());
        assert!(color("#a1b2c3ff").is_ok());
        assert!(color("red").is_err());
        assert!(color("#12345").is_err());
    }

    #[test]
    fn trims_and_limits_text() {
        assert_eq!(text("  hi ", "t", 10).unwrap(), "hi");
        assert!(text("   ", "t", 10).is_err());
        assert!(text("abcdefghijk", "t", 10).is_err());
    }
}

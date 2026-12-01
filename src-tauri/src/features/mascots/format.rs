//! Validation for the `tickbit.mascot` asset format (see docs/MASCOT_FORMAT.md).
//!
//! The backend is the authority on what gets persisted: every project saved or
//! imported is structurally checked here, including decoding each cel's pixels.
//! Unknown fields are preserved verbatim so newer clients can extend the format.
use std::collections::{HashMap, HashSet};

use serde::Deserialize;
use serde_json::Value;

use crate::core::validate;
use crate::error::{invalid, AppResult};

pub const FORMAT_ID: &str = "tickbit.mascot";
/// Format ids written by earlier versions (the app was called Daybit). Still accepted.
pub const LEGACY_FORMAT_IDS: &[&str] = &["daybit.mascot"];
pub const CURRENT_VERSION: u32 = 1;
pub const MAX_BYTES: usize = 16 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Project {
    format: String,
    format_version: u32,
    id: String,
    name: String,
    #[serde(default)]
    description: String,
    width: u32,
    height: u32,
    palette: Vec<String>,
    layers: Vec<Layer>,
    animations: Vec<Animation>,
    #[serde(default)]
    events: HashMap<String, String>,
}

#[derive(Deserialize)]
struct Layer {
    id: String,
    name: String,
}

#[derive(Deserialize)]
struct Animation {
    id: String,
    name: String,
    frames: Vec<Frame>,
    #[serde(default = "one")]
    speed: f64,
}

fn one() -> f64 {
    1.0
}

#[derive(Deserialize)]
struct Frame {
    duration: u32,
    #[serde(default)]
    cels: HashMap<String, String>,
}

/// Summary extracted from a validated project, used for DB metadata.
#[derive(Debug, Clone)]
pub struct ProjectSummary {
    pub id: String,
    pub name: String,
    pub description: String,
    pub format_version: u32,
    pub width: u32,
    pub height: u32,
}

fn slug_ok(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Decodes an `rle1` cel: comma-separated `index` or `index*count` tokens.
/// An empty string is a fully transparent cel.
pub fn decode_rle(data: &str, expected_len: usize, palette_len: usize) -> AppResult<Vec<u8>> {
    let mut out = Vec::with_capacity(expected_len);
    if data.is_empty() {
        out.resize(expected_len, 0);
        return Ok(out);
    }
    for token in data.split(',') {
        let (idx, count) = match token.split_once('*') {
            Some((i, n)) => (i, n.parse::<usize>().map_err(|_| invalid("bad run length"))?),
            None => (token, 1),
        };
        let idx: usize = idx.parse().map_err(|_| invalid("bad palette index"))?;
        if idx >= palette_len {
            return Err(invalid("palette index out of range"));
        }
        if out.len() + count > expected_len {
            return Err(invalid("cel has too many pixels"));
        }
        out.extend(std::iter::repeat_n(idx as u8, count));
    }
    if out.len() != expected_len {
        return Err(invalid("cel has the wrong number of pixels"));
    }
    Ok(out)
}

/// Upgrades older format versions in place. Only v1 exists today; future
/// versions add arms here so old exports keep importing.
pub fn migrate(value: &mut Value) -> AppResult<()> {
    if let Some(obj) = value.as_object_mut() {
        let legacy = obj.get("format").and_then(Value::as_str).is_some_and(|f| LEGACY_FORMAT_IDS.contains(&f));
        if legacy {
            obj.insert("format".into(), Value::String(FORMAT_ID.into()));
        }
    }
    let version = value.get("formatVersion").and_then(Value::as_u64).unwrap_or(0) as u32;
    if version == 0 || version > CURRENT_VERSION {
        return Err(invalid(format!(
            "unsupported mascot format version {version} (this app supports up to {CURRENT_VERSION})"
        )));
    }
    Ok(())
}

pub fn validate_project(value: &Value) -> AppResult<ProjectSummary> {
    let p: Project = serde_json::from_value(value.clone()).map_err(|e| invalid(format!("not a valid mascot: {e}")))?;
    if p.format != FORMAT_ID && !LEGACY_FORMAT_IDS.contains(&p.format.as_str()) {
        return Err(invalid("not a TickBit mascot file"));
    }
    if p.format_version == 0 || p.format_version > CURRENT_VERSION {
        return Err(invalid("unsupported mascot format version"));
    }
    validate::id(&p.id)?;
    let name = validate::text(&p.name, "Mascot name", 60)?;
    validate::optional_text(&p.description, "Description", 500)?;
    if !(8..=128).contains(&p.width) || !(8..=128).contains(&p.height) {
        return Err(invalid("canvas must be between 8 and 128 pixels"));
    }
    if p.palette.is_empty() || p.palette.len() > 256 {
        return Err(invalid("palette must have 1-256 colors"));
    }
    for c in &p.palette {
        validate::color(c)?;
    }
    if p.layers.is_empty() || p.layers.len() > 16 {
        return Err(invalid("a mascot needs 1-16 layers"));
    }
    let mut layer_ids = HashSet::new();
    for l in &p.layers {
        if !slug_ok(&l.id) || !layer_ids.insert(l.id.as_str()) {
            return Err(invalid("invalid or duplicate layer id"));
        }
        validate::text(&l.name, "Layer name", 40)?;
    }
    if p.animations.is_empty() || p.animations.len() > 64 {
        return Err(invalid("a mascot needs 1-64 animations"));
    }
    let px = (p.width * p.height) as usize;
    let mut anim_ids = HashSet::new();
    for a in &p.animations {
        if !slug_ok(&a.id) || !anim_ids.insert(a.id.as_str()) {
            return Err(invalid("invalid or duplicate animation id"));
        }
        validate::text(&a.name, "Animation name", 40)?;
        if !(0.1..=8.0).contains(&a.speed) {
            return Err(invalid("animation speed must be between 0.1 and 8"));
        }
        if a.frames.is_empty() || a.frames.len() > 128 {
            return Err(invalid(format!("animation '{}' needs 1-128 frames", a.name)));
        }
        for f in &a.frames {
            if !(16..=10_000).contains(&f.duration) {
                return Err(invalid("frame duration must be 16-10000 ms"));
            }
            for (layer, data) in &f.cels {
                if !layer_ids.contains(layer.as_str()) {
                    return Err(invalid("cel references unknown layer"));
                }
                decode_rle(data, px, p.palette.len())?;
            }
        }
    }
    for (event, anim) in &p.events {
        if !slug_ok(event) || !anim_ids.contains(anim.as_str()) {
            return Err(invalid(format!("event '{event}' maps to unknown animation")));
        }
    }
    Ok(ProjectSummary {
        id: p.id,
        name,
        description: p.description,
        format_version: p.format_version,
        width: p.width,
        height: p.height,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample() -> Value {
        json!({
            "format": FORMAT_ID, "formatVersion": 1,
            "id": "8a6f2a5e-8d0e-4c8f-9a51-2f7b3f0c1d11", "name": "Test",
            "width": 8, "height": 8,
            "palette": ["#00000000", "#ffffff"],
            "layers": [{"id": "body", "name": "Body"}],
            "animations": [{"id": "idle", "name": "Idle", "loop": true, "speed": 1.0,
                "frames": [{"id": "f1", "duration": 200, "cels": {"body": "0*60,1*4"}}]}],
            "events": {"idle": "idle"},
            "futureField": {"kept": true}
        })
    }

    #[test]
    fn accepts_valid_project() {
        let s = validate_project(&sample()).unwrap();
        assert_eq!(s.width, 8);
    }

    #[test]
    fn rejects_wrong_pixel_count() {
        let mut v = sample();
        v["animations"][0]["frames"][0]["cels"]["body"] = json!("0*10");
        assert!(validate_project(&v).is_err());
    }

    #[test]
    fn rejects_unknown_event_target() {
        let mut v = sample();
        v["events"]["click"] = json!("nope");
        assert!(validate_project(&v).is_err());
    }

    #[test]
    fn legacy_format_id_is_migrated() {
        let mut v = sample();
        v["format"] = json!("daybit.mascot");
        assert!(validate_project(&v).is_ok());
        migrate(&mut v).unwrap();
        assert_eq!(v["format"], FORMAT_ID);
    }

    #[test]
    fn rle_roundtrip_shapes() {
        assert_eq!(decode_rle("", 4, 2).unwrap(), vec![0, 0, 0, 0]);
        assert_eq!(decode_rle("1,0*2,1", 4, 2).unwrap(), vec![1, 0, 0, 1]);
        assert!(decode_rle("2", 1, 2).is_err());
    }
}

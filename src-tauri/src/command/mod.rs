mod windows;
use windows::enumerate;
use ddc_winapi::Monitor;

use crate::{constants::*, models::display::{Display, Feature, Identity, WriteOutcome}};
use std::{collections::{HashMap, HashSet}, sync::Mutex, time::Duration};
use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};

pub struct Target<M> {
    identity: Identity,
    monitor: Option<M>,
}

// All hardware I/O runs on blocking workers, serialized across commands.
static BUS: Mutex<()> = Mutex::new(());

fn targets() -> Result<Vec<Target<Monitor>>, String> {
    let mut targets = enumerate()?;
    let mut counts = HashMap::new();
    let mut profiles = HashMap::new();
    for target in &targets {
        *counts.entry(target.identity.id.clone()).or_insert(0usize) += 1;
        if let Some(p) = &target.identity.profile_id {
            *profiles.entry(p.clone()).or_insert(0usize) += 1;
        }
    }
    for (index, target) in targets.iter_mut().enumerate() {
        if counts[&target.identity.id] > 1 {
            target.identity.id = format!("ambiguous:{}:{index}", target.identity.id);
            target.identity.control_error = Some("Duplicate device identity; control disabled.".into());
            target.monitor = None;
        }
        if target.identity.profile_id.as_ref().is_some_and(|p| profiles[p] > 1) {
            target.identity.profile_id = None;
        }
    }
    targets.sort_by(|a, b| {
        (!a.identity.primary, a.identity.bounds.x, a.identity.bounds.y, &a.identity.id)
            .cmp(&(!b.identity.primary, b.identity.bounds.x, b.identity.bounds.y, &b.identity.id))
    });
    Ok(targets)
}

fn edid_identity(bytes: &[u8]) -> (Option<String>, Option<String>) {
    if bytes.len() < 128 || bytes[..8] != [0,255,255,255,255,255,255,0]
        || bytes[..128].iter().fold(0u8, |a, b| a.wrapping_add(*b)) != 0 {
        return (None, None);
    }
    let mut name = None;
    let mut serial = None;
    for descriptor in bytes[54..126].chunks_exact(18) {
        if descriptor[..3] != [0,0,0] { continue; }
        let text = String::from_utf8_lossy(&descriptor[5..18]).trim_matches(|c: char| c == '\0' || c.is_whitespace()).to_owned();
        if text.is_empty() { continue; }
        match descriptor[3] {
            0xfc => name = Some(text),
            0xff => serial = Some(text),
            _ => {}
        }
    }
    let number = u32::from_le_bytes([bytes[12], bytes[13], bytes[14], bytes[15]]);
    if serial.is_none() && number != 0 && number != u32::MAX { serial = Some(number.to_string()); }
    (name, serial)
}

// Parse only direct children of vcp(...), never nested values belonging to another feature.
fn input_codes(raw: &str) -> Vec<u16> {
    let tokens: Vec<String> = raw.replace('(', " ( ").replace(')', " ) ")
        .split_whitespace().map(str::to_ascii_lowercase).collect();
    let mut result = Vec::new();
    let Some(start) = tokens.windows(2).position(|w| w[0] == "vcp" && w[1] == "(") else { return result; };
    let mut depth = 1usize;
    let mut i = start + 2;
    while i < tokens.len() && depth > 0 {
        let token = &tokens[i];
        if depth == 1 && token == "60" && tokens.get(i+1).map(String::as_str) == Some("(") {
            i += 2;
            while i < tokens.len() && tokens[i] != ")" {
                let t = &tokens[i];
                if t == "(" { return Vec::new(); }
                if t.is_empty() || t.len() > 4 || !t.bytes().all(|b| b.is_ascii_hexdigit()) { return Vec::new(); }
                let Ok(code) = u16::from_str_radix(t, 16) else { return Vec::new(); };
                if code != 0 && !result.contains(&code) { result.push(code); }
                i += 1;
            }
            if i == tokens.len() { return Vec::new(); }
        } else if token == "(" { depth += 1; }
        else if token == ")" { depth -= 1; }
        i += 1;
    }
    if depth != 0 { return Vec::new(); }
    result
}

fn read(monitor: &Monitor, code: u8) -> Feature {
    match monitor.winapi_get_vcp_feature_and_vcp_feature_reply(code) {
        Ok((_kind, current, maximum)) => {
            let current = u16::try_from(current).ok();
            let maximum = if matches!(code, INPUT_SOURCE_CODE | SPEAKER_MUTE_CODE) {
                None
            } else {
                u16::try_from(maximum).ok()
            };
            Feature { current, maximum, error: if current.is_none() {
                Some(format!("VCP 0x{code:02X} returned an out-of-range value"))
            } else { None } }
        }
        Err(error) => Feature { current: None, maximum: None, error: Some(format!("VCP 0x{code:02X} unavailable: {error}")) },
    }
}

fn capabilities(monitor: &Monitor) -> Result<Vec<u8>, String> {
    let len = monitor.winapi_get_capabilities_string_length().map_err(|e| e.to_string())? as usize;
    if len == 0 || len > 65536 { return Err("Invalid capabilities length".into()); }
    let mut bytes = vec![0; len];
    monitor.winapi_capabilities_request_and_capabilities_reply(&mut bytes).map_err(|e| e.to_string())?;
    if let Some(end) = bytes.iter().position(|&b| b == 0) { bytes.truncate(end); }
    Ok(bytes)
}

fn snapshot(target: Target<Monitor>) -> Display {
    let (capabilities, capabilities_error) = match target.monitor.as_ref() {
        Some(m) => match capabilities(m) {
            Ok(bytes) => (Some(String::from_utf8_lossy(&bytes).trim_end_matches('\0').to_owned()), None),
            Err(error) => (None, Some(format!("Capabilities could not be read ({error:?}); use a confirmed manual input code."))),
        },
        None => (None, target.identity.control_error.clone()),
    };
    let feature = |code| match target.monitor.as_mut() {
        Some(monitor) => read(monitor, code),
        None => Feature { current: None, maximum: None, error: target.identity.control_error.clone() },
    };
    let input = feature(INPUT_SOURCE_CODE);
    let brightness = feature(BRIGHTNESS_CODE);
    let contrast = feature(CONTRAST_CODE);
    let sharpness = feature(SHARPNESS_CODE);
    let volume = feature(SPEAKER_VOLUME_CODE);
    let mute = feature(SPEAKER_MUTE_CODE);
    let input_codes = capabilities.as_deref().map(input_codes).unwrap_or_default();
    Display { identity: target.identity, input, brightness, contrast, sharpness, volume, mute,
        input_codes, capabilities, capabilities_error }
}

async fn blocking<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = BUS.lock().map_err(|_| "DDC worker lock poisoned".to_owned())?;
        work()
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_displays() -> Result<Vec<Display>, String> {
    blocking(|| Ok(targets()?.into_iter().map(snapshot).collect())).await
}

#[tauri::command]
pub async fn get_topology() -> Result<Vec<Identity>, String> {
    blocking(|| Ok(targets()?.into_iter().map(|t| t.identity).collect())).await
}

#[tauri::command]
pub async fn set_feature(id: String, code: u8, value: u16) -> Result<WriteOutcome, String> {
    blocking(move || {
        if ![INPUT_SOURCE_CODE, BRIGHTNESS_CODE, CONTRAST_CODE, SHARPNESS_CODE,
            SPEAKER_VOLUME_CODE, SPEAKER_MUTE_CODE].contains(&code) {
            return Err("Unknown feature".into());
        }
        let target = targets()?.into_iter().find(|t| t.identity.id == id)
            .ok_or("Display disconnected or identity changed; refresh before retrying")?;
        let monitor = target.monitor.as_ref().ok_or("Display cannot be safely controlled")?;
        if code == SPEAKER_MUTE_CODE {
            if ![1, 2].contains(&value) || !matches!(read(monitor, code).current, Some(1 | 2)) {
                return Err("Standard audio mute values are not supported".into());
            }
        } else if code == INPUT_SOURCE_CODE {
            if value == 0 { return Err("Input code zero is invalid".into()); }
        } else {
            let feature = read(monitor, code);
            if feature.current.is_none() || !feature.maximum.is_some_and(|max| max > 0 && value <= max) {
                return Err("Feature unavailable or value out of range".into());
            }
        }
        monitor.winapi_set_vcp_feature(code, u32::from(value)).map_err(|error| format!("DDC write failed (VCP 0x{code:02X}): {error:?}"))?;
        let observed = if code == INPUT_SOURCE_CODE {
            let mut observed = None;
            for _ in 0..3 {
                std::thread::sleep(Duration::from_millis(400));
                observed = read(monitor, code).current;
                if observed == Some(value) || observed.is_none() { break; }
            }
            observed
        } else { read(monitor, code).current };
        Ok(match observed {
            Some(actual) if actual == value => WriteOutcome { status: "verified", observed, error: None },
            Some(_) => WriteOutcome { status: "mismatch", observed, error: Some("Monitor returned a different value".into()) },
            None => WriteOutcome { status: "unverified", observed, error: Some("Request sent, but the monitor could not be read back".into()) },
        })
    }).await
}

#[tauri::command]
pub async fn identify_displays(app: AppHandle, ids: Vec<String>) -> Result<(), String> {
    let displays = get_topology().await?;
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?.as_nanos();
    let mut locations = HashSet::new();
    for (index, id) in ids.iter().enumerate() {
        let Some(display) = displays.iter().find(|d| &d.id == id) else { return Err("Display topology changed; refresh and identify again".into()); };
        let b = &display.bounds;
        if !locations.insert((b.x, b.y)) { continue; }
        let label = format!("identify-{}-{stamp}", index + 1);
        let window = WebviewWindowBuilder::new(&app, label, WebviewUrl::App("index.html".into()))
            .title("Identify display").decorations(false).resizable(false)
            .always_on_top(true).skip_taskbar(true).focused(false).visible(false)
            .inner_size(220.0, 120.0).build().map_err(|e| e.to_string())?;
        // Close even if positioning/showing fails.
        let closer = window.clone();
        std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(3)); let _ = closer.close(); });
        {
            // Move to the intended monitor first so the window's DPI is correct.
            window.set_position(tauri::PhysicalPosition::new(b.x, b.y)).map_err(|e| e.to_string())?;
            let size = window.outer_size().map_err(|e| e.to_string())?;
            window.set_position(tauri::PhysicalPosition::new(
                b.x + (b.width as i32 - size.width as i32) / 2,
                b.y + (b.height as i32 - size.height as i32) / 2)).map_err(|e| e.to_string())?;
        }
        window.show().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn capabilities_ignore_nested_and_preserve_unknown_codes() {
        assert_eq!(input_codes("(model(A)vcp(14(60 01) 60(0f 11 1B 1234 11) 62))"), vec![15,17,27,0x1234]);
        assert!(input_codes("vcp(14(60 01) 62)").is_empty());
        assert!(input_codes("vcp(60(11").is_empty());
        assert!(input_codes("vcp(60)").is_empty());
        assert!(input_codes("vcp(60(11 garbage))").is_empty());
        assert_eq!(input_codes("vcp(60(00 11))"), vec![17]);
    }
    #[test]
    fn valid_edid_extracts_serial_and_name() {
        let mut bytes = [0u8; 128];
        bytes[..8].copy_from_slice(&[0,255,255,255,255,255,255,0]);
        bytes[12..16].copy_from_slice(&1234u32.to_le_bytes());
        bytes[57] = 0xfc;
        bytes[59..65].copy_from_slice(b"Panel\n");
        bytes[75] = 0xff;
        bytes[77..83].copy_from_slice(b"ABC42\n");
        bytes[127] = 0u8.wrapping_sub(bytes[..127].iter().fold(0u8, |a,b| a.wrapping_add(*b)));
        assert_eq!(edid_identity(&bytes), (Some("Panel".into()), Some("ABC42".into())));
        bytes[75] = 0;
        bytes[127] = 0u8.wrapping_sub(bytes[..127].iter().fold(0u8, |a,b| a.wrapping_add(*b)));
        assert_eq!(edid_identity(&bytes), (Some("Panel".into()), Some("1234".into())));
    }
    #[test]
    fn invalid_edid_is_not_identity() {
        assert_eq!(edid_identity(&[0; 128]), (None,None));
        assert_eq!(edid_identity(&[]), (None,None));
    }
}

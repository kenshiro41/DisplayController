use super::Target;
use crate::models::display::{Bounds, Identity};
use core_graphics::display::CGDisplay;
use ddc_macos::Monitor;
use std::collections::HashMap;

pub fn enumerate() -> Result<Vec<Target<Monitor>>, String> {
    let active = CGDisplay::active_displays().map_err(|e| format!("CoreGraphics enumeration failed: {e:?}"))?;
    let mut monitors = HashMap::<u32, Vec<Monitor>>::new();
    let (ddc_monitors, enumeration_error) = match Monitor::enumerate() {
        Ok(monitors) => (monitors, None),
        Err(error) => (Vec::new(), Some(format!("DDC enumeration failed: {error:?}"))),
    };
    for monitor in ddc_monitors {
        monitors.entry(monitor.handle().id).or_default().push(monitor);
    }
    let mut targets = Vec::new();
    for id in active {
        let display = CGDisplay::new(id);
        let bounds = display.bounds();
        let vendor = display.vendor_number();
        let model = display.model_number();
        let mut candidates = monitors.remove(&id).unwrap_or_default();
        let mirror = display.is_in_mirror_set();
        let ambiguous = mirror || candidates.len() > 1;
        let monitor = if candidates.len() == 1 && !ambiguous { candidates.pop() } else { None };
        let (edid_name, edid_serial) = monitor.as_ref().and_then(|m| m.edid())
            .as_deref().map(super::edid_identity).unwrap_or_default();
        let serial = edid_serial.or_else(|| {
            let number = display.serial_number();
            if number == 0 || number == u32::MAX { None } else { Some(number.to_string()) }
        });
        let profile_id = serial.as_ref().map(|s| format!("macos:{vendor}:{model}:{s}"));
        let name = edid_name.or_else(|| monitor.as_ref().and_then(|m| m.product_name()))
            .unwrap_or_else(|| format!("Display {vendor:04X}:{model:04X}"));
        let control_error = if ambiguous {
            Some("Mirrored or ambiguous display; DDC control disabled.".into())
        } else if monitor.is_none() {
            Some(enumeration_error.clone().unwrap_or_else(|| "DDC unavailable for this display.".into()))
        } else if serial.is_none() {
            Some("No reliable serial identity; DDC control disabled to prevent targeting a replacement display.".into())
        } else { None };
        targets.push(Target {
            identity: Identity {
                id: format!("macos:{id}:{vendor}:{model}:{}", serial.as_deref().unwrap_or("")),
                profile_id, name, serial, connection: None,
                bounds: Bounds { x: bounds.origin.x as i32, y: bounds.origin.y as i32,
                    width: bounds.size.width.max(1.0) as u32, height: bounds.size.height.max(1.0) as u32 },
                width: display.pixels_wide() as u64, height: display.pixels_high() as u64,
                primary: display.is_main(), control_error: control_error.clone(),
            },
            monitor: if control_error.is_none() { monitor } else { None },
        });
    }
    Ok(targets)
}

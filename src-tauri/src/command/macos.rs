use super::Target;
use crate::models::display::{Bounds, Identity};
use ddc_macos::Monitor;

pub fn enumerate() -> Result<Vec<Target<Monitor>>, String> {
    let mut targets = Vec::new();
    for monitor in Monitor::enumerate().map_err(|e| format!("{e:?}"))? {
        let display = monitor.handle();
        let bounds = display.bounds();
        let vendor = display.vendor_number();
        let model = display.model_number();
        let (edid_name, edid_serial) = monitor.edid().as_deref().map(super::edid_identity).unwrap_or_default();
        let serial = edid_serial.or_else(|| monitor.serial_number());
        let profile_id = serial.as_ref().map(|s| format!("macos:{vendor}:{model}:{s}"));
        let id = format!("macos:{}:{}:{}:{}", display.id, vendor, model, serial.as_deref().unwrap_or(""));
        targets.push(Target {
            identity: Identity {
                id, profile_id, name: edid_name.unwrap_or_else(|| monitor.description()), serial,
                connection: None,
                bounds: Bounds { x: bounds.origin.x as i32, y: bounds.origin.y as i32,
                    width: bounds.size.width.max(1.0) as u32, height: bounds.size.height.max(1.0) as u32 },
                width: display.pixels_wide() as u64, height: display.pixels_high() as u64,
                primary: display.is_main(), control_error: None,
            },
            monitor: Some(monitor),
        });
    }
    Ok(targets)
}

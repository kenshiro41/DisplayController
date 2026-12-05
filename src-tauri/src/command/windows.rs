use super::Target;
use crate::models::display::{Bounds, Identity};
use ddc_winapi::{enumerate_monitors, get_physical_monitors_from_hmonitor, Monitor};
use std::{ffi::c_void, mem, ptr};

#[repr(C)]
struct Rect { left: i32, top: i32, right: i32, bottom: i32 }
#[repr(C)]
struct MonitorInfo { size: u32, monitor: Rect, work: Rect, flags: u32, device: [u16; 32] }
#[repr(C)]
struct DisplayDevice {
    size: u32, name: [u16; 32], description: [u16; 128], flags: u32,
    id: [u16; 128], key: [u16; 128],
}
#[link(name = "user32")]
extern "system" {
    fn GetMonitorInfoW(monitor: *mut c_void, info: *mut MonitorInfo) -> i32;
    fn EnumDisplayDevicesW(device: *const u16, index: u32, info: *mut DisplayDevice, flags: u32) -> i32;
}
#[link(name = "advapi32")]
extern "system" {
    fn RegGetValueW(key: *mut c_void, subkey: *const u16, value: *const u16,
        flags: u32, kind: *mut u32, data: *mut c_void, size: *mut u32) -> i32;
}

fn utf16(value: &[u16]) -> String {
    String::from_utf16_lossy(&value[..value.iter().position(|&v| v == 0).unwrap_or(value.len())])
}
fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

// A monitor interface path identifies a device instance, not a disposable DDC handle.
fn monitor_paths(device: &[u16]) -> Vec<(String, String)> {
    let mut paths = Vec::new();
    for index in 0..128 {
        let mut info: DisplayDevice = unsafe { mem::zeroed() };
        info.size = mem::size_of::<DisplayDevice>() as u32;
        if unsafe { EnumDisplayDevicesW(device.as_ptr(), index, &mut info, 1) } == 0 { break; }
        let path = utf16(&info.id);
        if info.flags & 1 != 0 && !path.is_empty() {
            paths.push((path.to_ascii_lowercase(), utf16(&info.description)));
        }
    }
    paths.sort();
    paths.dedup();
    paths
}

fn edid(path: &str) -> Option<Vec<u8>> {
    // GUID_DEVINTERFACE_MONITOR path -> PnP device instance registry key.
    let mut parts = path.strip_prefix(r"\\?\")?.split('#');
    if !parts.next()?.eq_ignore_ascii_case("display") { return None; }
    let model = parts.next()?;
    let instance = parts.next()?;
    if model.contains('\\') || instance.contains('\\') { return None; }
    let key = wide(&format!(r"SYSTEM\CurrentControlSet\Enum\DISPLAY\{}\{}\Device Parameters", model, instance));
    let value = wide("EDID");
    let mut bytes = vec![0u8; 4096];
    let mut len = bytes.len() as u32;
    let hklm = 0x80000002u32 as i32 as isize as *mut c_void;
    let result = unsafe {
        RegGetValueW(hklm, key.as_ptr(), value.as_ptr(), 8, ptr::null_mut(), bytes.as_mut_ptr().cast(), &mut len)
    };
    if result != 0 || len as usize > bytes.len() { return None; }
    bytes.truncate(len as usize);
    Some(bytes)
}

pub fn enumerate() -> Result<Vec<Target<Monitor>>, String> {
    let mut targets = Vec::new();
    for handle in enumerate_monitors().map_err(|e| e.to_string())? {
        let mut info: MonitorInfo = unsafe { mem::zeroed() };
        info.size = mem::size_of::<MonitorInfo>() as u32;
        if unsafe { GetMonitorInfoW(handle.cast(), &mut info) } == 0 { continue; }
        let device = utf16(&info.device);
        let paths = monitor_paths(&info.device);
        let physical = get_physical_monitors_from_hmonitor(handle)
            .map(|monitors| monitors.into_iter().map(|m| unsafe { Monitor::new(m) }).collect::<Vec<_>>());
        let (mut monitors, enumeration_error) = match physical {
            Ok(monitors) => (monitors, None),
            Err(error) => (Vec::new(), Some(error.to_string())),
        };
        // The API supplies no reliable ordering for several physical monitors sharing a
        // logical monitor (clone/tile). Never guess the association.
        let unambiguous = paths.len() == 1 && monitors.len() == 1 && paths == monitor_paths(&info.device);
        let (path, friendly) = if paths.len() == 1 {
            (Some(paths[0].0.clone()), paths[0].1.clone())
        } else { (None, device.clone()) };
        let data = path.as_deref().and_then(edid);
        let (model, serial) = data.as_deref().map(super::edid_identity).unwrap_or_default();
        let name = model.filter(|n| !n.is_empty()).or_else(|| {
            if unambiguous { Some(monitors[0].description()) } else { None }
        }).filter(|n| !n.is_empty()).unwrap_or(friendly);
        let profile_id = path.as_ref().map(|p| format!("windows:{}:{}", p, serial.as_deref().unwrap_or("")));
        let id = profile_id.clone().unwrap_or_else(|| format!("windows:unmapped:{}", device));
        let width = (info.monitor.right - info.monitor.left).max(1) as u32;
        let height = (info.monitor.bottom - info.monitor.top).max(1) as u32;
        let control_error = if unambiguous { None } else {
            Some(enumeration_error.unwrap_or_else(|| format!(
                "Cannot safely match {} monitor devices to {} DDC targets (clone, topology change, unsupported display or driver).",
                paths.len(), monitors.len())))
        };
        targets.push(Target {
            identity: Identity {
                id, profile_id, name, serial, connection: path,
                bounds: Bounds { x: info.monitor.left, y: info.monitor.top, width, height },
                width: width as u64, height: height as u64, primary: info.flags & 1 != 0,
                control_error,
            },
            monitor: if unambiguous { monitors.pop() } else { None },
        });
    }
    Ok(targets)
}

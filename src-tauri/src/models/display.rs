use serde::Serialize;

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct Bounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct Identity {
    pub id: String,
    pub profile_id: Option<String>,
    pub name: String,
    pub serial: Option<String>,
    pub connection: Option<String>,
    pub bounds: Bounds,
    pub width: u64,
    pub height: u64,
    pub primary: bool,
    pub control_error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct Feature {
    pub current: Option<u16>,
    pub maximum: Option<u16>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct Display {
    #[serde(flatten)]
    pub identity: Identity,
    pub input: Feature,
    pub brightness: Feature,
    pub contrast: Feature,
    pub sharpness: Feature,
    pub volume: Feature,
    pub mute: Feature,
    pub input_codes: Vec<u16>,
    pub capabilities: Option<String>,
    pub capabilities_error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct WriteOutcome {
    pub status: &'static str,
    pub observed: Option<u16>,
    pub error: Option<String>,
}

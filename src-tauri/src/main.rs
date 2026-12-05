#![cfg_attr(all(not(debug_assertions), target_os = "windows"), windows_subsystem = "windows")]

#[cfg(not(target_os = "windows"))]
compile_error!("Display Controller currently supports Windows only");

#[cfg(target_os = "windows")]
mod command;
mod constants;
mod models;

#[cfg(target_os = "windows")]
fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            command::get_displays,
            command::get_topology,
            command::set_feature,
            command::identify_displays,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

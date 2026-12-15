mod files;
mod history;
mod integration;
mod log;
mod pty;
mod shells;
mod store;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            log::init(app.handle());
            Ok(())
        })
        .manage(pty::PtyState::default())
        .manage(shells::ShellCache::default())
        .invoke_handler(tauri::generate_handler![
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            shells::shells_list,
            files::file_export,
            files::file_import,
            history::history_load,
            log::debug_log,
            log::debug_log_path,
            store::state_load,
            store::state_save,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kiln");
}

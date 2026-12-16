mod files;
mod history;
mod http;
mod integration;
mod log;
mod procs;
mod pty;
mod running;
mod secrets;
mod shells;
mod ssh;
mod store;
mod updates;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            log::init(app.handle());
            Ok(())
        })
        .manage(pty::PtyState::default())
        .manage(shells::ShellCache::default())
        .manage(procs::ProcState::default())
        .invoke_handler(tauri::generate_handler![
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            procs::procs_snapshot,
            procs::procs_under,
            procs::procs_stop,
            pty::pty_running,
            shells::shells_list,
            files::file_export,
            files::file_import,
            files::spec_pick,
            files::spec_read,
            files::spec_find,
            files::pick_key_file,
            history::history_load,
            http::http_send,
            secrets::secret_set,
            secrets::secret_get,
            secrets::secret_delete,
            secrets::secret_exists,
            log::debug_log,
            log::debug_log_path,
            store::state_load,
            store::state_save,
            updates::updates_enabled,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kiln");
}

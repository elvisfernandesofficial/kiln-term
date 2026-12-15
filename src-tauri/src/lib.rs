mod history;
mod integration;
mod pty;
mod shells;
mod store;

pub fn run() {
    tauri::Builder::default()
        .manage(pty::PtyState::default())
        .manage(shells::ShellCache::default())
        .invoke_handler(tauri::generate_handler![
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            shells::shells_list,
            history::history_load,
            store::state_load,
            store::state_save,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kiln");
}

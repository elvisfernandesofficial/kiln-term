//! Debug log: a plain text file in the app's log directory (see the palette
//! command "Show debug log location"). It records shell spawns, directory
//! changes and state restore so that bug reports can be diagnosed. It never
//! records anything typed or printed in a terminal.

use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::OnceLock,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

const MAX_BYTES: u64 = 1_000_000;
static LOG_FILE: OnceLock<PathBuf> = OnceLock::new();

pub fn init(app: &AppHandle) {
    if let Ok(dir) = app.path().app_log_dir() {
        let _ = fs::create_dir_all(&dir);
        let _ = LOG_FILE.set(dir.join("kiln-debug.log"));
    }
    write(&format!("--- Kiln {} started ---", env!("CARGO_PKG_VERSION")));
}

/// Append one line (with a UTC timestamp) to `path`, rotating it at ~1 MB.
pub fn append_line(path: &Path, line: &str) {
    if fs::metadata(path).map_or(false, |m| m.len() > MAX_BYTES) {
        let _ = fs::rename(path, path.with_extension("log.1"));
    }
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let (h, m, s) = ((secs / 3600) % 24, (secs / 60) % 60, secs % 60);
    let days = secs / 86400;
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "[day {days} {h:02}:{m:02}:{s:02}Z] {}", line.replace('\n', " "));
    }
}

pub fn write(line: &str) {
    if let Some(p) = LOG_FILE.get() {
        append_line(p, line);
    }
}

#[tauri::command]
pub fn debug_log(line: String) {
    write(&format!("ui: {}", line.chars().take(2000).collect::<String>()));
}

#[tauri::command]
pub fn debug_log_path() -> Option<String> {
    LOG_FILE.get().map(|p| p.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn appends_and_rotates() {
        let d = std::env::temp_dir().join(format!("kiln-log-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        let p = d.join("kiln-debug.log");
        append_line(&p, "one\ntwo");
        let text = fs::read_to_string(&p).unwrap();
        assert!(text.contains("one two") && text.lines().count() == 1);
        fs::write(&p, vec![b'x'; (MAX_BYTES + 1) as usize]).unwrap();
        append_line(&p, "after");
        assert!(p.with_extension("log.1").exists());
        assert_eq!(fs::read_to_string(&p).unwrap().lines().count(), 1);
    }
}

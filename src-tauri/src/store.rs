//! Persistence for app state (workspaces, tabs, settings) as a single JSON file
//! in the platform config directory. Writes are atomic (temp file + rename) so
//! a crash mid-write can never leave a truncated state file behind.

use std::{fs, io::Write, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager};

const STATE_FILE: &str = "state.json";

fn state_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(STATE_FILE))
}

pub fn read_state(path: &Path) -> Option<String> {
    let text = fs::read_to_string(path).ok()?;
    if serde_json::from_str::<serde_json::Value>(&text).is_ok() {
        Some(text)
    } else {
        // Keep the unreadable file for inspection rather than overwriting it.
        let _ = fs::rename(path, path.with_extension("corrupt.json"));
        None
    }
}

pub fn write_state(path: &Path, json: &str) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(json).map_err(|e| format!("invalid state: {e}"))?;
    let tmp = path.with_extension("json.tmp");
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(json.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn state_load(app: AppHandle) -> Result<Option<String>, String> {
    Ok(read_state(&state_path(&app)?))
}

#[tauri::command]
pub fn state_save(app: AppHandle, json: String) -> Result<(), String> {
    write_state(&state_path(&app)?, &json)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("kiln-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn roundtrip() {
        let p = temp_dir("rt").join("state.json");
        write_state(&p, r#"{"a":1}"#).unwrap();
        assert_eq!(read_state(&p).as_deref(), Some(r#"{"a":1}"#));
    }

    #[test]
    fn corrupt_file_is_set_aside() {
        let p = temp_dir("corrupt").join("state.json");
        fs::write(&p, "{not json").unwrap();
        assert!(read_state(&p).is_none());
        assert!(p.with_extension("corrupt.json").exists());
    }

    #[test]
    fn rejects_invalid_json() {
        let p = temp_dir("invalid").join("state.json");
        assert!(write_state(&p, "nope").is_err());
    }
}

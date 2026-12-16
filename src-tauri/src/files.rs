//! Native open/save dialogs for exporting and importing workspace files.
//!
//! The dialogs are opened from Rust so the web view never gets general file
//! access: it can only ask for "save this text" or "let me pick a file to read".

use std::{fs, io::Read, path::Path};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

/// Workspace files are small; refuse anything larger than this.
const MAX_IMPORT_BYTES: u64 = 2_000_000;

#[derive(serde::Serialize)]
pub struct PickedFile {
    pub path: String,
    pub name: String,
    pub contents: String,
}

/// Read a text file, refusing anything over `max` bytes.
pub fn read_limited(path: &Path, max: u64) -> Result<String, String> {
    let file = fs::File::open(path).map_err(|e| format!("Could not open the file: {e}"))?;
    let mut buf = Vec::new();
    file.take(max + 1)
        .read_to_end(&mut buf)
        .map_err(|e| format!("Could not read the file: {e}"))?;
    if buf.len() as u64 > max {
        return Err("The file is too large to be a workspace file.".into());
    }
    String::from_utf8(buf).map_err(|_| "The file is not a text file.".to_string())
}

/// Ask where to save, then write `contents`. Returns the chosen path, or None if cancelled.
#[tauri::command]
pub async fn file_export(app: AppHandle, suggested_name: String, contents: String, title: Option<String>) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title(title.unwrap_or_else(|| "Export workspaces".to_string()))
        .set_file_name(suggested_name)
        .add_filter("Kiln workspace file", &["json"])
        .blocking_save_file();
    let Some(path) = picked else { return Ok(None) };
    let path = path.into_path().map_err(|e| e.to_string())?;
    fs::write(&path, contents).map_err(|e| format!("Could not save the file: {e}"))?;
    Ok(Some(path.display().to_string()))
}

/// Ask for a file and return its text (nothing is parsed or run here). None if cancelled.
#[tauri::command]
pub async fn file_import(app: AppHandle, title: Option<String>) -> Result<Option<PickedFile>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title(title.unwrap_or_else(|| "Import workspaces".to_string()))
        .add_filter("Kiln workspace file", &["json"])
        .blocking_pick_file();
    let Some(path) = picked else { return Ok(None) };
    let path = path.into_path().map_err(|e| e.to_string())?;
    let contents = read_limited(&path, MAX_IMPORT_BYTES)?;
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    Ok(Some(PickedFile { path: path.display().to_string(), name, contents }))
}

/// Ask for a private key file and return only its path. The file is never read
/// by Kiln: ssh opens it itself. Starts in ~/.ssh when that folder exists.
#[tauri::command]
pub async fn pick_key_file(app: AppHandle) -> Result<Option<String>, String> {
    let mut dialog = app.dialog().file().set_title("Choose your private key file");
    let home = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")).ok();
    if let Some(dir) = home.map(|h| Path::new(&h).join(".ssh")).filter(|d| d.is_dir()) {
        dialog = dialog.set_directory(dir);
    }
    let Some(path) = dialog.blocking_pick_file() else { return Ok(None) };
    let path = path.into_path().map_err(|e| e.to_string())?;
    Ok(Some(path.display().to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_small_text_and_refuses_big_or_binary() {
        let dir = std::env::temp_dir().join(format!("kiln-files-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let ok = dir.join("ok.json");
        fs::write(&ok, "{\"a\":1}").unwrap();
        assert_eq!(read_limited(&ok, 100).unwrap(), "{\"a\":1}");
        assert!(read_limited(&ok, 3).unwrap_err().contains("too large"));
        let bin = dir.join("bin.json");
        fs::write(&bin, [0xff, 0xfe, 0x00]).unwrap();
        assert!(read_limited(&bin, 100).unwrap_err().contains("not a text file"));
        assert!(read_limited(&dir.join("missing.json"), 100).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}

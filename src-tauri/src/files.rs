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

/// API spec files: OpenAPI as json or yaml. Nothing else is ever read through these commands.
const SPEC_EXTS: [&str; 3] = ["json", "yaml", "yml"];
const SPEC_NAMES: [&str; 6] = ["openapi.yaml", "openapi.yml", "openapi.json", "swagger.yaml", "swagger.yml", "swagger.json"];

#[derive(serde::Serialize)]
pub struct SpecFile {
    pub path: String,
    pub name: String,
    pub contents: String,
    pub mtime_ms: u64,
}

fn spec_ext_ok(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| SPEC_EXTS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn mtime_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Read a spec file. With `since_ms`, returns None when the file has not changed since then.
pub fn read_spec(path: &Path, since_ms: Option<u64>) -> Result<Option<SpecFile>, String> {
    if !spec_ext_ok(path) {
        return Err("Only .json, .yaml and .yml files can be linked.".into());
    }
    let meta = fs::metadata(path).map_err(|_| "The file is no longer there.".to_string())?;
    if !meta.is_file() {
        return Err("That is not a file.".into());
    }
    let m = mtime_ms(path);
    if since_ms == Some(m) {
        return Ok(None);
    }
    let contents = read_limited(path, MAX_IMPORT_BYTES)?;
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    Ok(Some(SpecFile { path: path.display().to_string(), name, contents, mtime_ms: m }))
}

/// Look for a well-known spec file in a folder (and its docs/ and api/ folders). Returns its path.
pub fn find_spec(dir: &Path) -> Option<String> {
    for sub in ["", "docs", "api"] {
        let base = if sub.is_empty() { dir.to_path_buf() } else { dir.join(sub) };
        for n in SPEC_NAMES {
            let p = base.join(n);
            if p.is_file() && fs::metadata(&p).map(|m| m.len() <= MAX_IMPORT_BYTES).unwrap_or(false) {
                return Some(p.display().to_string());
            }
        }
    }
    None
}

/// Ask for an API spec (OpenAPI json or yaml) and read it.
#[tauri::command]
pub async fn spec_pick(app: AppHandle) -> Result<Option<SpecFile>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Choose an OpenAPI file")
        .add_filter("OpenAPI (json or yaml)", &SPEC_EXTS)
        .blocking_pick_file();
    let Some(path) = picked else { return Ok(None) };
    let path = path.into_path().map_err(|e| e.to_string())?;
    read_spec(&path, None)
}

/// Re-read a linked spec. None when it has not changed since `since_ms`.
#[tauri::command]
pub async fn spec_read(path: String, since_ms: Option<u64>) -> Result<Option<SpecFile>, String> {
    tauri::async_runtime::spawn_blocking(move || read_spec(Path::new(&path), since_ms))
        .await
        .map_err(|e| e.to_string())?
}

/// Is there an OpenAPI file in this folder? Returns its path.
#[tauri::command]
pub async fn spec_find(dir: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || find_spec(Path::new(&dir))).await.ok().flatten()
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

    #[test]
    fn spec_files_are_limited_to_json_and_yaml_and_found_by_name() {
        let dir = std::env::temp_dir().join(format!("kiln-spec-test-{}", std::process::id()));
        fs::create_dir_all(dir.join("docs")).unwrap();
        assert!(find_spec(&dir).is_none());
        fs::write(dir.join("docs").join("openapi.yaml"), "openapi: 3.0.0").unwrap();
        let found = find_spec(&dir).unwrap();
        let got = read_spec(Path::new(&found), None).unwrap().unwrap();
        assert_eq!(got.name, "openapi.yaml");
        // Unchanged since last read: nothing returned.
        assert!(read_spec(Path::new(&found), Some(got.mtime_ms)).unwrap().is_none());
        let txt = dir.join("secrets.txt");
        fs::write(&txt, "x").unwrap();
        assert!(read_spec(&txt, None).is_err());
        assert!(read_spec(&dir.join("docs"), None).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}

//! Tells the UI whether in-app updates are usable in this build.
//!
//! Updates need the updater public key in `tauri.conf.json` (`plugins.updater.pubkey`).
//! Until the real key is pasted there (see RELEASING.md) the key is a placeholder and the
//! UI quietly skips update checks, so nothing ever shows an error.

use tauri::AppHandle;

const PLACEHOLDER: &str = "REPLACE_WITH_UPDATER_PUBLIC_KEY";

fn key_is_real(pubkey: &str) -> bool {
    let k = pubkey.trim();
    !k.is_empty() && k != PLACEHOLDER
}

#[tauri::command]
pub fn updates_enabled(app: AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|v| v.get("pubkey"))
        .and_then(|v| v.as_str())
        .map(key_is_real)
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::key_is_real;

    #[test]
    fn placeholder_and_empty_keys_are_not_real() {
        assert!(!key_is_real(""));
        assert!(!key_is_real("  "));
        assert!(!key_is_real("REPLACE_WITH_UPDATER_PUBLIC_KEY"));
        assert!(key_is_real("dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6"));
    }
}

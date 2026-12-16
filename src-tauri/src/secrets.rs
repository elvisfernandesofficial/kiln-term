//! Secrets for the API tab (tokens, passwords, API keys, secret variables).
//!
//! They live in the operating system's keychain (Windows Credential Manager,
//! macOS Keychain, the Secret Service on Linux), never in Kiln's own files, so
//! saving, exporting or copying a workspace cannot leak them. If the keychain is
//! not available the secret is not saved; there is no fallback to a plain file.

use std::collections::HashMap;
use std::sync::Mutex;

const SERVICE: &str = "Kiln Terminal API";
const MAX_VALUE: usize = 16 * 1024;

/// Where secrets are kept. The real one is the OS keychain; tests use memory.
trait Store: Send + Sync {
    fn set(&self, key: &str, value: &str) -> Result<(), String>;
    fn get(&self, key: &str) -> Result<Option<String>, String>;
    fn delete(&self, key: &str) -> Result<(), String>;
}

struct Keychain;

impl Keychain {
    fn entry(key: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(SERVICE, key).map_err(explain)
    }
}

fn explain(e: keyring::Error) -> String {
    match e {
        keyring::Error::NoDefaultStore | keyring::Error::NoStorageAccess(_) => {
            "The system keychain is not available (on Linux this needs a running secret service such as GNOME Keyring or KWallet).".into()
        }
        other => format!("The system keychain refused: {other}"),
    }
}

impl Store for Keychain {
    fn set(&self, key: &str, value: &str) -> Result<(), String> {
        Self::entry(key)?.set_password(value).map_err(explain)
    }
    fn get(&self, key: &str) -> Result<Option<String>, String> {
        match Self::entry(key)?.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(explain(e)),
        }
    }
    fn delete(&self, key: &str) -> Result<(), String> {
        match Self::entry(key)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(explain(e)),
        }
    }
}

/// Keys look like `identity:<id>` or `var:<id>`; anything else is refused so the
/// web view cannot read or overwrite other programs' entries by naming them.
fn check_key(key: &str) -> Result<(), String> {
    let ok = match key.split_once(':') {
        Some((kind, id)) => {
            (kind == "identity" || kind == "var")
                && !id.is_empty()
                && id.len() <= 100
                && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        }
        None => false,
    };
    if ok { Ok(()) } else { Err("Invalid secret name.".into()) }
}

fn set_in(store: &dyn Store, key: &str, value: &str) -> Result<(), String> {
    check_key(key)?;
    if value.len() > MAX_VALUE {
        return Err("That secret is too long.".into());
    }
    if value.is_empty() {
        return store.delete(key);
    }
    store.set(key, value)
}

fn get_in(store: &dyn Store, key: &str) -> Result<Option<String>, String> {
    check_key(key)?;
    store.get(key)
}

fn exists_in(store: &dyn Store, keys: &[String]) -> Result<Vec<bool>, String> {
    keys.iter().map(|k| get_in(store, k).map(|v| v.is_some())).collect()
}

/// Run a keychain call off the async threads: some platforms talk to a service and can block.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn secret_set(key: String, value: String) -> Result<(), String> {
    blocking(move || set_in(&Keychain, &key, &value)).await
}

#[tauri::command]
pub async fn secret_get(key: String) -> Result<Option<String>, String> {
    blocking(move || get_in(&Keychain, &key)).await
}

#[tauri::command]
pub async fn secret_delete(key: String) -> Result<(), String> {
    blocking(move || {
        check_key(&key)?;
        Keychain.delete(&key)
    })
    .await
}

/// Which of the named secrets exist, without returning their values.
#[tauri::command]
pub async fn secret_exists(keys: Vec<String>) -> Result<Vec<bool>, String> {
    blocking(move || exists_in(&Keychain, &keys)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Default)]
    struct Memory(Mutex<HashMap<String, String>>);
    impl Store for Memory {
        fn set(&self, k: &str, v: &str) -> Result<(), String> {
            self.0.lock().unwrap().insert(k.into(), v.into());
            Ok(())
        }
        fn get(&self, k: &str) -> Result<Option<String>, String> {
            Ok(self.0.lock().unwrap().get(k).cloned())
        }
        fn delete(&self, k: &str) -> Result<(), String> {
            self.0.lock().unwrap().remove(k);
            Ok(())
        }
    }

    #[test]
    fn stores_reads_and_deletes() {
        let s = Memory::default();
        set_in(&s, "identity:abc-1", "tok").unwrap();
        assert_eq!(get_in(&s, "identity:abc-1").unwrap().as_deref(), Some("tok"));
        assert_eq!(exists_in(&s, &["identity:abc-1".into(), "var:nope".into()]).unwrap(), vec![true, false]);
        // An empty value removes the secret.
        set_in(&s, "identity:abc-1", "").unwrap();
        assert_eq!(get_in(&s, "identity:abc-1").unwrap(), None);
    }

    #[test]
    fn refuses_other_names_and_huge_values() {
        let s = Memory::default();
        for bad in ["", "token", "identity:", "other:x", "identity:a b", "var:../x", "identity:a:b"] {
            assert!(set_in(&s, bad, "x").is_err(), "{bad}");
            assert!(get_in(&s, bad).is_err(), "{bad}");
        }
        assert!(set_in(&s, "var:x", &"a".repeat(MAX_VALUE + 1)).is_err());
        assert!(s.0.lock().unwrap().is_empty());
    }
}

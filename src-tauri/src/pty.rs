//! Pseudo-terminal sessions. Each session owns a shell process; output is
//! streamed to the frontend over a Tauri channel as base64 chunks so that
//! multi-byte UTF-8 sequences are never split by the transport.

use base64::{engine::general_purpose::STANDARD, Engine};
use portable_pty::{native_pty_system, Child, MasterPty, PtySize};
use serde::Serialize;
use std::{
    collections::HashMap,
    io::{Read, Write},
    sync::{Arc, Mutex},
};
use crate::shells::{self, ShellCache};
use tauri::{ipc::Channel, AppHandle, Manager, State};

pub struct PtySession {
    master: Mutex<Box<dyn MasterPty + Send>>,
    writer: Mutex<Box<dyn Write + Send>>,
    child: Mutex<Box<dyn Child + Send + Sync>>,
    /// The shell's process id, for the processes panel.
    pid: Option<u32>,
}

impl PtyState {
    /// (terminal id, shell pid) of every live terminal.
    pub fn roots(&self) -> Vec<(String, u32)> {
        self.sessions.lock().unwrap().iter().filter_map(|(id, s)| s.pid.map(|p| (id.clone(), p))).collect()
    }

    /// Same, limited to the given terminal ids.
    pub fn roots_for(&self, ids: &[String]) -> Vec<(String, u32)> {
        let map = self.sessions.lock().unwrap();
        ids.iter().filter_map(|id| map.get(id).and_then(|s| s.pid).map(|p| (id.clone(), p))).collect()
    }
}

#[derive(Default)]
pub struct PtyState {
    sessions: Mutex<HashMap<String, Arc<PtySession>>>,
}

#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PtyEvent {
    Data { data: String },
    Exit { code: Option<u32> },
    /// The saved directory could not be used; the shell started in `used` instead.
    CwdFallback { requested: String, used: Option<String> },
}

fn home_dir() -> Option<String> {
    std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .ok()
}

#[tauri::command]
pub fn pty_spawn(
    app: AppHandle,
    state: State<'_, PtyState>,
    shells: State<'_, ShellCache>,
    cols: u16,
    rows: u16,
    cwd: Option<String>,
    shell: Option<String>,
    ssh: Option<crate::ssh::SshTarget>,
    on_event: Channel<PtyEvent>,
) -> Result<String, String> {
    let pair = native_pty_system()
        .openpty(PtySize {
            rows: rows.max(1),
            cols: cols.max(1),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())?;

    let mut notice = None;
    let cmd = if let Some(target) = ssh.as_ref() {
        target.validate()?;
        let program = crate::ssh::find_client()?;
        crate::log::write(&format!("spawn ssh target={} size={}x{}", target.label(), cols, rows));
        crate::ssh::command_for(&program, target)
    } else {
        let list = shells.get();
        let env_shell = std::env::var("SHELL").ok().filter(|_| !cfg!(windows));
        let (shell, n) = shells::resolve(&list, shell.as_deref(), env_shell.as_deref(), &shells::canonical)
            .ok_or_else(|| "no shell found on this machine".to_string())?;
        notice = n;
        // Best effort: without integration the shell still works, we just can't
        // track its directory.
        let dir = app
            .path()
            .app_config_dir()
            .map(|d| d.join("shell-integration"))
            .ok()
            .filter(|d| crate::integration::install_scripts(d).is_ok());
        let plan = shells::start_plan_for(shell, cwd.as_deref(), home_dir());
        crate::log::write(&format!(
            "spawn shell={} cwd={:?} start={:?} fallback={} size={}x{}",
            shell.id,
            cwd,
            plan.as_ref().and_then(|p| p.dir.clone()),
            plan.as_ref().map_or(false, |p| p.fell_back()),
            cols,
            rows
        ));
        if let Some(p) = plan.filter(|p| p.fell_back()) {
            let _ = on_event.send(PtyEvent::CwdFallback {
                requested: p.requested.unwrap_or_default(),
                used: p.dir,
            });
        }
        shells::command_for(shell, cwd.as_deref(), home_dir(), dir.as_deref())
    };
    let what = ssh.as_ref().map(|t| format!("ssh {}", t.label())).unwrap_or_else(|| "shell".into());

    let child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| {
            crate::log::write(&format!("spawn FAILED {what} err={e}"));
            format!("Could not start {what}: {e}")
        })?;
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;

    // Tell the user (in the terminal itself) when a saved shell was replaced.
    if let Some(n) = notice {
        let msg = format!("\x1b[33m[Kiln] {n}\x1b[0m\r\n");
        let _ = on_event.send(PtyEvent::Data { data: STANDARD.encode(msg) });
    }

    let id = uuid::Uuid::new_v4().to_string();
    crate::log::write(&format!("spawned id={id}"));
    let pid = child.process_id();
    let session = Arc::new(PtySession {
        pid,
        master: Mutex::new(pair.master),
        writer: Mutex::new(writer),
        child: Mutex::new(child),
    });
    state
        .sessions
        .lock()
        .unwrap()
        .insert(id.clone(), session.clone());

    let log_id = id.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 16 * 1024];
        let mut first = true;
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    if first {
                        first = false;
                        crate::log::write(&format!("first output id={log_id} bytes={n}"));
                    }
                    let data = STANDARD.encode(&buf[..n]);
                    if on_event.send(PtyEvent::Data { data }).is_err() {
                        break;
                    }
                }
            }
        }
        let code = session
            .child
            .lock()
            .ok()
            .and_then(|mut c| c.wait().ok())
            .map(|s| s.exit_code());
        crate::log::write(&format!("exit id={log_id} code={code:?}"));
        let _ = on_event.send(PtyEvent::Exit { code });
    });

    Ok(id)
}

fn session(state: &State<'_, PtyState>, id: &str) -> Result<Arc<PtySession>, String> {
    state
        .sessions
        .lock()
        .unwrap()
        .get(id)
        .cloned()
        .ok_or_else(|| format!("no such terminal: {id}"))
}

#[tauri::command]
pub fn pty_write(state: State<'_, PtyState>, id: String, data: String) -> Result<(), String> {
    let s = session(&state, &id)?;
    let mut w = s.writer.lock().unwrap();
    w.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    w.flush().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn pty_resize(
    state: State<'_, PtyState>,
    id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let s = session(&state, &id)?;
    let master = s.master.lock().unwrap();
    master
        .resize(PtySize {
            rows: rows.max(1),
            cols: cols.max(1),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn pty_kill(state: State<'_, PtyState>, id: String) -> Result<(), String> {
    let removed = state.sessions.lock().unwrap().remove(&id);
    crate::log::write(&format!("kill id={id} found={}", removed.is_some()));
    if let Some(s) = removed {
        let _ = s.child.lock().unwrap().kill();
    }
    Ok(())
}

#[derive(Serialize)]
pub struct Running {
    pub id: String,
    pub procs: Vec<crate::running::Proc>,
}

/// For each terminal id, the programs its shell has started and that are still running.
#[tauri::command]
pub fn pty_running(state: State<'_, PtyState>, ids: Vec<String>) -> Vec<Running> {
    let roots: Vec<(String, Option<u32>)> = {
        let map = state.sessions.lock().unwrap();
        ids.into_iter()
            .filter_map(|id| {
                let s = map.get(&id)?;
                let pid = s.child.lock().ok().and_then(|c| c.process_id());
                Some((id, pid))
            })
            .collect()
    };
    if roots.is_empty() {
        return Vec::new();
    }
    let table = crate::running::snapshot();
    roots
        .into_iter()
        .map(|(id, pid)| Running {
            procs: pid.map(|p| crate::running::descendants(&table, p)).unwrap_or_default(),
            id,
        })
        .collect()
}

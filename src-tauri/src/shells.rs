#![allow(dead_code)] // each platform only uses its own detection branch
//! Shell detection and launch. Each terminal can run a different shell: the
//! frontend asks for the detected list (`shells_list`) and passes a shell id
//! to `pty_spawn`. Everything that decides *what* to detect or *how* to launch
//! is pure so it can be tested on any platform.

use crate::integration::{self, ShellKind};
use portable_pty::CommandBuilder;
use serde::Serialize;
use std::{
    path::Path,
    sync::Mutex,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Launch {
    /// Run `program` directly (integration chosen from its name).
    Native,
    /// Git for Windows' bash: needs a login-style startup to get its PATH.
    GitBash,
    /// A WSL distro, started through `wsl.exe` and the bundled launcher script.
    Wsl(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Shell {
    /// Stable id stored with tabs: a path on macOS/Linux, `pwsh`, `powershell`,
    /// `cmd`, `gitbash` or `wsl:<distro>` on Windows.
    pub id: String,
    pub name: String,
    pub program: String,
    pub launch: Launch,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ShellInfo {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellList {
    pub shells: Vec<ShellInfo>,
    pub default_id: String,
}

#[derive(Default)]
pub struct ShellCache(Mutex<Option<Vec<Shell>>>);

impl ShellCache {
    /// The cached list, detecting it first if needed.
    pub fn get(&self) -> Vec<Shell> {
        if let Some(list) = self.0.lock().unwrap().clone() {
            return list;
        }
        let list = detect_all();
        *self.0.lock().unwrap() = Some(list.clone());
        list
    }

    fn set(&self, list: Vec<Shell>) {
        *self.0.lock().unwrap() = Some(list);
    }

    fn peek(&self) -> Option<Vec<Shell>> {
        self.0.lock().unwrap().clone()
    }
}

fn to_list(shells: &[Shell]) -> ShellList {
    ShellList {
        shells: shells
            .iter()
            .map(|s| ShellInfo { id: s.id.clone(), name: s.name.clone() })
            .collect(),
        default_id: pick_default(shells, env_shell().as_deref())
            .map(|s| s.id.clone())
            .unwrap_or_default(),
    }
}

/// Detected shells. `refresh` forces a new scan (e.g. after installing WSL).
#[tauri::command]
pub async fn shells_list(
    cache: tauri::State<'_, ShellCache>,
    refresh: Option<bool>,
) -> Result<ShellList, String> {
    if refresh != Some(true) {
        if let Some(list) = cache.peek() {
            return Ok(to_list(&list));
        }
    }
    let list = tauri::async_runtime::spawn_blocking(detect_all)
        .await
        .map_err(|e| e.to_string())?;
    cache.set(list.clone());
    Ok(to_list(&list))
}

fn env_shell() -> Option<String> {
    if cfg!(windows) {
        None
    } else {
        std::env::var("SHELL").ok().filter(|s| !s.is_empty())
    }
}

// ---------------------------------------------------------------------------
// Pure helpers

/// Entries of an /etc/shells file that are real interactive shells.
pub fn parse_etc_shells(text: &str) -> Vec<String> {
    const SKIP: [&str; 10] = ["tmux", "rbash", "nologin", "false", "true", "sync", "halt", "shutdown", "git-shell", "screen"];
    let mut out: Vec<String> = Vec::new();
    for line in text.lines() {
        let l = line.trim();
        if !l.starts_with('/') {
            continue;
        }
        let base = l.rsplit('/').next().unwrap_or(l);
        if SKIP.contains(&base) || out.iter().any(|o| o == l) {
            continue;
        }
        out.push(l.to_string());
    }
    out
}

fn friendly_name(path: &str) -> String {
    let base = path.rsplit(['/', '\\']).next().unwrap_or(path);
    let base = base.strip_suffix(".exe").unwrap_or(base);
    match base {
        "pwsh" => "PowerShell".to_string(),
        other => other.to_string(),
    }
}

/// Shells for macOS/Linux, in preference order: `$SHELL` first, then
/// /etc/shells, then well-known shells found on PATH. `canon` maps a path to a
/// canonical form (symlinks resolved, `None` when it isn't an executable file)
/// so `/bin/bash` and `/usr/bin/bash` collapse into one entry.
pub fn unix_shells(
    env_shell: Option<&str>,
    etc_shells: &str,
    path_lookup: &dyn Fn(&str) -> Option<String>,
    canon: &dyn Fn(&str) -> Option<String>,
) -> Vec<Shell> {
    let mut candidates: Vec<String> = Vec::new();
    if let Some(s) = env_shell {
        candidates.push(s.to_string());
    }
    candidates.extend(parse_etc_shells(etc_shells));
    for name in ["zsh", "bash", "fish", "pwsh"] {
        if let Some(p) = path_lookup(name) {
            candidates.push(p);
        }
    }
    let mut seen: Vec<String> = Vec::new();
    let mut found: Vec<String> = Vec::new();
    for c in candidates {
        let Some(real) = canon(&c) else { continue };
        if seen.contains(&real) {
            continue;
        }
        seen.push(real);
        found.push(c);
    }
    let mut shells: Vec<Shell> = found
        .iter()
        .map(|p| Shell { id: p.clone(), name: friendly_name(p), program: p.clone(), launch: Launch::Native })
        .collect();
    // Two different installs with the same name (system and Homebrew bash):
    // show the full path so they can be told apart.
    let names: Vec<String> = shells.iter().map(|s| s.name.clone()).collect();
    for sh in shells.iter_mut() {
        if names.iter().filter(|n| **n == sh.name).count() > 1 {
            sh.name = format!("{} ({})", sh.name, sh.program);
        }
    }
    if shells.is_empty() {
        shells.push(Shell {
            id: "/bin/sh".into(),
            name: "sh".into(),
            program: "/bin/sh".into(),
            launch: Launch::Native,
        });
    }
    shells
}

/// What was found on a Windows machine.
#[derive(Default, Debug)]
pub struct WindowsFound {
    pub pwsh: Option<String>,
    pub powershell: Option<String>,
    pub cmd: Option<String>,
    pub git_bash: Option<String>,
    pub wsl_distros: Vec<String>,
}

pub fn windows_shells(f: WindowsFound) -> Vec<Shell> {
    let mut v = Vec::new();
    fn push(v: &mut Vec<Shell>, id: &str, name: &str, program: String, launch: Launch) {
        v.push(Shell { id: id.to_string(), name: name.to_string(), program, launch });
    }
    if let Some(p) = f.pwsh {
        push(&mut v, "pwsh", "PowerShell 7", p, Launch::Native);
    }
    if let Some(p) = f.powershell {
        push(&mut v, "powershell", "Windows PowerShell", p, Launch::Native);
    }
    if let Some(p) = f.cmd {
        push(&mut v, "cmd", "Command Prompt", p, Launch::Native);
    }
    if let Some(p) = f.git_bash {
        push(&mut v, "gitbash", "Git Bash", p, Launch::GitBash);
    }
    for d in f.wsl_distros {
        push(&mut v, &format!("wsl:{d}"), &format!("WSL: {d}"), "wsl.exe".to_string(), Launch::Wsl(d.clone()));
    }
    if v.is_empty() {
        push(&mut v, "cmd", "Command Prompt", "cmd.exe".into(), Launch::Native);
    }
    v
}

/// Parse the output of `wsl.exe -l -q`. It is UTF-16LE (sometimes with a BOM);
/// plain UTF-8 is accepted too. Docker's internal distros are not shells.
pub fn parse_wsl_list(raw: &[u8]) -> Vec<String> {
    let text = if raw.len() >= 2 && raw.iter().skip(1).step_by(2).filter(|b| **b == 0).count() * 2 >= raw.len() / 2 {
        let units: Vec<u16> = raw.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        String::from_utf16_lossy(&units)
    } else {
        String::from_utf8_lossy(raw).into_owned()
    };
    let mut out: Vec<String> = Vec::new();
    for line in text.lines() {
        let name = line.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}' || c == '\0');
        if name.is_empty() || name.starts_with("docker-desktop") || out.iter().any(|o| o == name) {
            continue;
        }
        out.push(name.to_string());
    }
    out
}

/// Which side of the Windows/WSL/POSIX boundary a path has to make sense on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CwdTarget {
    Windows,
    Wsl,
    Posix,
}

fn is_drive_path(p: &str) -> bool {
    let b = p.as_bytes();
    b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b.len() == 2 || b[2] == b'/' || b[2] == b'\\')
}

/// Make a remembered directory usable by a different kind of shell, or `None`
/// when it cannot be (the terminal then starts in the home directory).
pub fn translate_cwd(cwd: &str, target: CwdTarget) -> Option<String> {
    let cwd = cwd.strip_prefix(r"\\?\").unwrap_or(cwd);
    if cwd.is_empty() {
        return None;
    }
    let unc_wsl = ["\\\\wsl$\\", "\\\\wsl.localhost\\"]
        .iter()
        .find_map(|p| cwd.strip_prefix(p));
    match target {
        CwdTarget::Posix => (cwd.starts_with('/')).then(|| cwd.to_string()),
        CwdTarget::Wsl => {
            if is_drive_path(cwd) {
                let drive = cwd[..1].to_ascii_lowercase();
                let rest = cwd[2..].replace('\\', "/");
                let rest = rest.trim_end_matches('/');
                Some(format!("/mnt/{drive}{}{rest}", if rest.starts_with('/') || rest.is_empty() { "" } else { "/" }))
            } else if let Some(rest) = unc_wsl {
                // \\wsl$\Ubuntu\home\me -> /home/me
                let rest = rest.replace('\\', "/");
                Some(match rest.split_once('/') {
                    Some((_, tail)) => format!("/{tail}"),
                    None => "/".to_string(),
                })
            } else if cwd.starts_with('/') {
                Some(cwd.to_string())
            } else {
                None
            }
        }
        CwdTarget::Windows => {
            if is_drive_path(cwd) {
                Some(cwd.to_string())
            } else if let Some(rest) = cwd.strip_prefix("/mnt/") {
                // /mnt/c/Users/me -> C:\Users\me
                let (drive, tail) = rest.split_once('/').unwrap_or((rest, ""));
                (drive.len() == 1 && drive.as_bytes()[0].is_ascii_alphabetic())
                    .then(|| format!("{}:\\{}", drive.to_ascii_uppercase(), tail.replace('/', "\\")))
            } else if cwd.starts_with("\\\\") {
                Some(cwd.to_string())
            } else {
                None
            }
        }
    }
}

/// `PROMPT` value for cmd.exe: report the directory with OSC 9;9 (which
/// ConPTY passes through) before the normal prompt.
pub fn cmd_prompt(existing: Option<&str>) -> String {
    format!("$e]9;9;$P$e\\{}", existing.filter(|s| !s.is_empty()).unwrap_or("$P$G"))
}

/// Pick the shell for `wanted`. Unknown or missing ids fall back to the
/// default, with a message to show in the terminal when an id was given.
pub fn resolve<'a>(
    shells: &'a [Shell],
    wanted: Option<&str>,
    env_shell: Option<&str>,
    canon: &dyn Fn(&str) -> Option<String>,
) -> Option<(&'a Shell, Option<String>)> {
    let wanted = wanted.filter(|w| !w.is_empty());
    if let Some(w) = wanted {
        // The same shell can be reached by several paths (/bin/zsh and
        // /usr/bin/zsh), so fall back to comparing resolved paths.
        let found = shells.iter().find(|s| s.id == w).or_else(|| {
            let real = canon(w)?;
            shells.iter().find(|s| canon(&s.id).as_deref() == Some(real.as_str()))
        });
        if let Some(s) = found {
            return Some((s, None));
        }
    }
    let def = pick_default(shells, env_shell)?;
    let notice = wanted.map(|w| {
        let shown = w.strip_prefix("wsl:").map(|d| format!("WSL: {d}")).unwrap_or_else(|| w.to_string());
        format!("{shown} is not available any more, so Kiln started {} instead.", def.name)
    });
    Some((def, notice))
}

pub fn pick_default<'a>(shells: &'a [Shell], env_shell: Option<&str>) -> Option<&'a Shell> {
    env_shell
        .and_then(|e| shells.iter().find(|s| s.program == e))
        .or_else(|| shells.first())
}

// ---------------------------------------------------------------------------
// Launching

fn arg_path(p: &Path) -> String {
    let s = p.display().to_string();
    if cfg!(windows) { s.replace('\\', "/") } else { s }
}

/// Result of probing a directory: a disconnected network drive or removed
/// medium can hang for a long time, so the probe is bounded.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DirCheck {
    Yes,
    No,
    /// Did not answer in time; treated as unavailable and not probed further.
    Unreachable,
}

/// Probe `path` on a helper thread, giving up after `limit`.
pub fn check_dir(path: &str, limit: std::time::Duration) -> DirCheck {
    let (tx, rx) = std::sync::mpsc::channel();
    let p = path.to_string();
    std::thread::spawn(move || {
        let _ = tx.send(Path::new(&p).is_dir());
    });
    match rx.recv_timeout(limit) {
        Ok(true) => DirCheck::Yes,
        Ok(false) => DirCheck::No,
        Err(_) => DirCheck::Unreachable,
    }
}

/// Where a new shell will start and whether that differs from what was asked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartPlan {
    /// Directory to start in (`None` lets the OS pick, only when home is unknown too).
    pub dir: Option<String>,
    /// The remembered directory, when it could not be used as is.
    pub requested: Option<String>,
}

impl StartPlan {
    pub fn fell_back(&self) -> bool {
        self.requested.is_some()
    }
}

/// Decide the start directory: the remembered one if it exists, else its
/// nearest existing parent (never a filesystem root or a folder above home),
/// else home. `probe` answers whether a path is a directory.
pub fn plan_start_dir(
    cwd: Option<&str>,
    home: Option<&str>,
    target: CwdTarget,
    probe: &dyn Fn(&str) -> DirCheck,
) -> StartPlan {
    let home_dir = home.map(str::to_string);
    let Some(raw) = cwd.map(str::trim).filter(|c| !c.is_empty()) else {
        return StartPlan { dir: home_dir, requested: None };
    };
    let gone = |dir: Option<String>| StartPlan { dir, requested: Some(raw.to_string()) };
    let Some(path) = translate_cwd(raw, target) else {
        return gone(home_dir);
    };
    match probe(&path) {
        DirCheck::Yes => return StartPlan { dir: Some(path), requested: None },
        DirCheck::Unreachable => return gone(home_dir),
        DirCheck::No => {}
    }
    let mut cur = Path::new(&path).to_path_buf();
    while let Some(parent) = cur.parent().map(Path::to_path_buf) {
        // A root has no parent, so `parent` here is never above the drive/filesystem root.
        if parent.parent().is_none() || parent.as_os_str().is_empty() {
            break;
        }
        let ps = parent.display().to_string();
        let above_home = home.map_or(false, |h| Path::new(h).starts_with(&parent) && Path::new(h) != parent);
        if above_home {
            break;
        }
        match probe(&ps) {
            DirCheck::Yes => return gone(Some(ps)),
            DirCheck::Unreachable => break,
            DirCheck::No => cur = parent,
        }
    }
    gone(home_dir)
}

fn native_target() -> CwdTarget {
    if cfg!(windows) { CwdTarget::Windows } else { CwdTarget::Posix }
}

/// The start plan for a shell that runs on the host (not WSL, which checks
/// inside the distro itself). Checks the disk now, before the shell exists.
pub fn start_plan_for(shell: &Shell, cwd: Option<&str>, home: Option<String>) -> Option<StartPlan> {
    if matches!(shell.launch, Launch::Wsl(_)) {
        return None;
    }
    Some(plan_start_dir(cwd, home.as_deref(), native_target(), &|p| {
        check_dir(p, std::time::Duration::from_millis(1500))
    }))
}

/// The directory to start in for a non-WSL shell: the remembered one when it
/// exists (translated if it came from another kind of shell), else its nearest
/// existing parent, else home.
pub fn start_dir(cwd: Option<&str>, home: Option<String>) -> Option<String> {
    plan_start_dir(cwd, home.as_deref(), native_target(), &|p| {
        check_dir(p, std::time::Duration::from_millis(1500))
    })
    .dir
}

/// Build the command for `shell`. `integration_dir` holds the installed shell
/// integration scripts.
pub fn command_for(shell: &Shell, cwd: Option<&str>, home: Option<String>, integration_dir: Option<&Path>) -> CommandBuilder {
    let mut cmd = CommandBuilder::new(&shell.program);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    cmd.env("TERM_PROGRAM", "Kiln");
    match &shell.launch {
        Launch::Wsl(distro) => {
            cmd.arg("-d");
            cmd.arg(distro);
            cmd.arg("--exec");
            cmd.arg("sh");
            let start = cwd
                .and_then(|c| translate_cwd(c, CwdTarget::Wsl))
                .unwrap_or_else(|| "~".to_string());
            match integration_dir.and_then(|d| translate_cwd(&d.display().to_string(), CwdTarget::Wsl)) {
                Some(dir) => {
                    cmd.arg(format!("{dir}/kiln-wsl.sh"));
                    cmd.arg(start);
                    cmd.arg(dir);
                }
                // No integration (scripts could not be installed): plain login shell.
                None => {
                    cmd.arg("-c");
                    cmd.arg(r#"cd "$1" 2>/dev/null || cd "$HOME"; exec "${SHELL:-/bin/sh}""#);
                    cmd.arg("kiln");
                    cmd.arg(start);
                }
            }
            if let Some(h) = home {
                cmd.cwd(h);
            }
            return cmd;
        }
        Launch::GitBash => {
            cmd.env("KILN_LOGIN", "1");
            cmd.env("CHERE_INVOKING", "1");
        }
        Launch::Native => {}
    }
    if let Some(dir) = integration_dir {
        match integration::detect(&shell.program) {
            ShellKind::Bash => {
                cmd.arg("--rcfile");
                cmd.arg(arg_path(&dir.join("kiln.bash")));
            }
            kind => integration::apply(kind, &mut cmd, dir),
        }
    }
    if shell.launch == Launch::GitBash {
        // Force interactive mode. It must come AFTER `--rcfile`: bash only
        // recognises long options before short ones, so `-i --rcfile x` fails
        // with "bash: --: invalid option".
        cmd.arg("-i");
    }
    if let Some(d) = start_dir(cwd, home) {
        cmd.cwd(d);
    }
    cmd
}

// ---------------------------------------------------------------------------
// Detection (touches the machine)

pub fn path_lookup(name: &str) -> Option<String> {
    let exts: &[&str] = if cfg!(windows) { &[".exe", ".cmd", ""] } else { &[""] };
    let paths = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&paths) {
        for ext in exts {
            let f = dir.join(format!("{name}{ext}"));
            if f.is_file() {
                return Some(f.display().to_string());
            }
        }
    }
    None
}

/// Canonical form of a shell path, for telling whether two paths are the same
/// shell. Non-paths (`pwsh`, `wsl:Ubuntu`) have none.
pub fn canonical(path: &str) -> Option<String> {
    #[cfg(not(windows))]
    {
        canon_exec(path)
    }
    #[cfg(windows)]
    {
        std::fs::canonicalize(path).ok().map(|p| p.display().to_string())
    }
}

#[cfg(not(windows))]
fn canon_exec(path: &str) -> Option<String> {
    use std::os::unix::fs::PermissionsExt;
    let real = std::fs::canonicalize(path).ok()?;
    let meta = std::fs::metadata(&real).ok()?;
    (meta.is_file() && meta.permissions().mode() & 0o111 != 0).then(|| real.display().to_string())
}

#[cfg(not(windows))]
pub fn detect_all() -> Vec<Shell> {
    let etc = std::fs::read_to_string("/etc/shells").unwrap_or_default();
    unix_shells(env_shell().as_deref(), &etc, &path_lookup, &canon_exec)
}

#[cfg(windows)]
pub fn detect_all() -> Vec<Shell> {
    use std::os::windows::process::CommandExt;
    use std::{process::{Command, Stdio}, time::Duration};
    let env = |k: &str| std::env::var(k).ok().filter(|v| !v.is_empty());
    let file = |p: String| Path::new(&p).is_file().then_some(p);
    let pf = env("ProgramFiles");
    let pf86 = env("ProgramFiles(x86)");
    let local = env("LOCALAPPDATA");
    let sysroot = env("SystemRoot");

    let pwsh = path_lookup("pwsh").or_else(|| pf.clone().and_then(|d| file(format!(r"{d}\PowerShell\7\pwsh.exe"))));
    let powershell = sysroot
        .clone()
        .and_then(|d| file(format!(r"{d}\System32\WindowsPowerShell\v1.0\powershell.exe")))
        .or_else(|| path_lookup("powershell"));
    let cmd = env("COMSPEC").and_then(file).or_else(|| path_lookup("cmd"));
    let git_bash = [
        pf.map(|d| format!(r"{d}\Git\bin\bash.exe")),
        pf86.map(|d| format!(r"{d}\Git\bin\bash.exe")),
        local.map(|d| format!(r"{d}\Programs\Git\bin\bash.exe")),
    ]
    .into_iter()
    .flatten()
    .find_map(file);

    // `wsl -l -q` can stall when WSL is half-installed, so give it a deadline.
    let wsl_distros = (|| {
        let wsl = sysroot.and_then(|d| file(format!(r"{d}\System32\wsl.exe")))?;
        let child = Command::new(wsl)
            .args(["-l", "-q"])
            .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .ok()?;
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let _ = tx.send(child.wait_with_output());
        });
        let out = rx.recv_timeout(Duration::from_secs(5)).ok()?.ok()?;
        out.status.success().then(|| parse_wsl_list(&out.stdout))
    })()
    .unwrap_or_default();

    windows_shells(WindowsFound { pwsh, powershell, cmd, git_bash, wsl_distros })
}

#[cfg(test)]
mod tests {
    #[test]
    fn start_plan_uses_existing_dir() {
        let probe = |p: &str| if p == "/work/app" { DirCheck::Yes } else { DirCheck::No };
        let plan = plan_start_dir(Some("/work/app"), Some("/home/me"), CwdTarget::Posix, &probe);
        assert_eq!(plan, StartPlan { dir: Some("/work/app".into()), requested: None });
        assert!(!plan.fell_back());
    }

    #[test]
    fn start_plan_falls_back_to_nearest_parent() {
        let probe = |p: &str| if p == "/work" { DirCheck::Yes } else { DirCheck::No };
        let plan = plan_start_dir(Some("/work/app/src"), Some("/home/me"), CwdTarget::Posix, &probe);
        assert_eq!(plan.dir.as_deref(), Some("/work"));
        assert_eq!(plan.requested.as_deref(), Some("/work/app/src"));
    }

    #[test]
    fn start_plan_skips_roots_and_folders_above_home() {
        // Only the root and /home exist: neither is a sensible place to land.
        let probe = |p: &str| if p == "/" || p == "/home" { DirCheck::Yes } else { DirCheck::No };
        let plan = plan_start_dir(Some("/home/me/gone/deep"), Some("/home/me"), CwdTarget::Posix, &probe);
        assert_eq!(plan.dir.as_deref(), Some("/home/me"));
        assert!(plan.fell_back());
        let plan = plan_start_dir(Some("/gone/deep"), Some("/home/me"), CwdTarget::Posix, &probe);
        assert_eq!(plan.dir.as_deref(), Some("/home/me"));
    }

    #[test]
    fn start_plan_goes_home_when_unreachable_or_untranslatable() {
        let hang = |_: &str| DirCheck::Unreachable;
        let plan = plan_start_dir(Some("/mnt/net/proj"), Some("/home/me"), CwdTarget::Posix, &hang);
        assert_eq!(plan.dir.as_deref(), Some("/home/me"));
        assert!(plan.fell_back());
        // A Linux path is meaningless to a Windows shell.
        let yes = |_: &str| DirCheck::Yes;
        let plan = plan_start_dir(Some("/home/me/x"), Some(r"C:\Users\me"), CwdTarget::Windows, &yes);
        assert_eq!(plan.dir.as_deref(), Some(r"C:\Users\me"));
        assert!(plan.fell_back());
    }

    #[test]
    fn start_plan_without_saved_dir_is_not_a_fallback() {
        let no = |_: &str| DirCheck::No;
        let plan = plan_start_dir(None, Some("/home/me"), CwdTarget::Posix, &no);
        assert_eq!(plan.dir.as_deref(), Some("/home/me"));
        assert!(!plan.fell_back());
        let plan = plan_start_dir(Some("  "), Some("/home/me"), CwdTarget::Posix, &no);
        assert!(!plan.fell_back());
    }

    #[test]
    fn check_dir_on_real_disk() {
        let d = std::env::temp_dir();
        let lim = std::time::Duration::from_secs(5);
        assert_eq!(check_dir(&d.display().to_string(), lim), DirCheck::Yes);
        assert_eq!(check_dir(&d.join("kiln-no-such-dir-xyz").display().to_string(), lim), DirCheck::No);
    }

    use super::*;

    fn s(id: &str) -> Shell {
        Shell { id: id.into(), name: id.into(), program: id.into(), launch: Launch::Native }
    }

    #[test]
    fn etc_shells_drops_comments_and_nologin() {
        let t = "# comment\n/bin/sh\n/bin/bash\n/usr/sbin/nologin\n\n/bin/bash\n/usr/bin/zsh\nnot-a-path\n";
        assert_eq!(parse_etc_shells(t), vec!["/bin/sh", "/bin/bash", "/usr/bin/zsh"]);
    }

    #[test]
    fn unix_list_puts_env_shell_first_and_dedupes_symlinks() {
        let canon = |p: &str| match p {
            "/bin/bash" | "/usr/bin/bash" => Some("/usr/bin/bash".to_string()),
            "/usr/bin/zsh" => Some("/usr/bin/zsh".to_string()),
            _ => None, // fish isn't installed
        };
        let lookup = |n: &str| (n == "zsh").then(|| "/usr/bin/zsh".to_string());
        let list = unix_shells(Some("/usr/bin/zsh"), "/bin/bash\n/usr/bin/bash\n/usr/bin/fish\n", &lookup, &canon);
        let ids: Vec<_> = list.iter().map(|x| x.id.as_str()).collect();
        assert_eq!(ids, vec!["/usr/bin/zsh", "/bin/bash"]);
        assert_eq!(list[0].name, "zsh");
    }

    #[test]
    fn same_named_shells_show_their_path() {
        let canon = |p: &str| Some(p.to_string());
        let list = unix_shells(None, "/bin/bash\n/opt/homebrew/bin/bash\n", &|_| None, &canon);
        assert_eq!(list[0].name, "bash (/bin/bash)");
        assert_eq!(list[1].name, "bash (/opt/homebrew/bin/bash)");
    }

    #[test]
    fn unix_list_never_empty() {
        let list = unix_shells(None, "", &|_| None, &|_| None);
        assert_eq!(list[0].id, "/bin/sh");
    }

    #[test]
    fn windows_list_order_and_ids() {
        let list = windows_shells(WindowsFound {
            pwsh: Some(r"C:\Program Files\PowerShell\7\pwsh.exe".into()),
            powershell: Some("powershell.exe".into()),
            cmd: Some("cmd.exe".into()),
            git_bash: Some(r"C:\Program Files\Git\bin\bash.exe".into()),
            wsl_distros: vec!["Ubuntu".into(), "Debian".into()],
        });
        let ids: Vec<_> = list.iter().map(|x| x.id.as_str()).collect();
        assert_eq!(ids, vec!["pwsh", "powershell", "cmd", "gitbash", "wsl:Ubuntu", "wsl:Debian"]);
        assert_eq!(list[4].launch, Launch::Wsl("Ubuntu".into()));
        assert_eq!(list[4].name, "WSL: Ubuntu");
    }

    #[test]
    fn parses_utf16_wsl_output() {
        let text = "\u{feff}Ubuntu\r\ndocker-desktop\r\ndocker-desktop-data\r\nDebian\r\n";
        let raw: Vec<u8> = text.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
        assert_eq!(parse_wsl_list(&raw), vec!["Ubuntu", "Debian"]);
        assert_eq!(parse_wsl_list(b"Ubuntu\nArch\n"), vec!["Ubuntu", "Arch"]);
        assert!(parse_wsl_list(b"").is_empty());
    }

    #[test]
    fn translates_paths_between_worlds() {
        use CwdTarget::*;
        assert_eq!(translate_cwd(r"C:\Users\me\proj", Wsl).as_deref(), Some("/mnt/c/Users/me/proj"));
        assert_eq!(translate_cwd("D:/data", Wsl).as_deref(), Some("/mnt/d/data"));
        assert_eq!(translate_cwd(r"C:\", Wsl).as_deref(), Some("/mnt/c"));
        assert_eq!(translate_cwd(r"\\wsl$\Ubuntu\home\me", Wsl).as_deref(), Some("/home/me"));
        assert_eq!(translate_cwd(r"\\wsl.localhost\Ubuntu", Wsl).as_deref(), Some("/"));
        assert_eq!(translate_cwd("/home/me", Wsl).as_deref(), Some("/home/me"));
        assert_eq!(translate_cwd("/mnt/c/Users/me", Windows).as_deref(), Some(r"C:\Users\me"));
        assert_eq!(translate_cwd("/mnt/c", Windows).as_deref(), Some(r"C:\"));
        assert_eq!(translate_cwd("/home/me", Windows), None);
        assert_eq!(translate_cwd("C:/Users/me", Windows).as_deref(), Some("C:/Users/me"));
        assert_eq!(translate_cwd(r"\\?\C:\x", Windows).as_deref(), Some(r"C:\x"));
        assert_eq!(translate_cwd("C:/Users/me", Posix), None);
        assert_eq!(translate_cwd("/tmp", Posix).as_deref(), Some("/tmp"));
        assert_eq!(translate_cwd("", Wsl), None);
    }

    #[test]
    fn cmd_prompt_keeps_user_prompt() {
        assert_eq!(cmd_prompt(None), "$e]9;9;$P$e\\$P$G");
        assert_eq!(cmd_prompt(Some("$T$G")), "$e]9;9;$P$e\\$T$G");
    }

    #[test]
    fn resolve_falls_back_with_notice() {
        let list = vec![s("/bin/zsh"), s("/bin/bash")];
        let id = |p: &str| Some(p.to_string());
        let (sh, note) = resolve(&list, Some("/bin/bash"), None, &id).unwrap();
        assert_eq!((sh.id.as_str(), note), ("/bin/bash", None));
        let (sh, note) = resolve(&list, Some("/bin/fish"), Some("/bin/bash"), &id).unwrap();
        assert_eq!(sh.id, "/bin/bash");
        assert!(note.unwrap().contains("/bin/fish is not available"));
        let (sh, note) = resolve(&list, None, None, &id).unwrap();
        assert_eq!((sh.id.as_str(), note), ("/bin/zsh", None));
        let (_, note) = resolve(&list, Some("wsl:Gone"), None, &id).unwrap();
        assert!(note.unwrap().starts_with("WSL: Gone"));
        assert!(resolve(&[], None, None, &id).is_none());
        // Same shell under another path (usr-merge symlinks).
        let alias = |p: &str| Some(p.replace("/usr/bin", "/bin"));
        let (sh, note) = resolve(&list, Some("/usr/bin/zsh"), None, &alias).unwrap();
        assert_eq!((sh.id.as_str(), note), ("/bin/zsh", None));
    }

    #[test]
    fn wsl_command_uses_launcher_script_and_translated_paths() {
        let shell = Shell { id: "wsl:Ubuntu".into(), name: "WSL: Ubuntu".into(), program: "wsl.exe".into(), launch: Launch::Wsl("Ubuntu".into()) };
        let integ = Path::new(r"C:\Users\me\AppData\Roaming\kiln\shell-integration");
        let args = |cwd: Option<&str>| -> Vec<String> {
            command_for(&shell, cwd, None, Some(integ))
                .get_argv()
                .iter()
                .map(|a| a.to_string_lossy().into_owned())
                .collect()
        };
        let dir = "/mnt/c/Users/me/AppData/Roaming/kiln/shell-integration";
        assert_eq!(
            args(Some(r"C:\proj")),
            vec!["wsl.exe", "-d", "Ubuntu", "--exec", "sh", &format!("{dir}/kiln-wsl.sh"), "/mnt/c/proj", dir]
        );
        assert_eq!(args(Some("/home/me"))[6], "/home/me");
        assert_eq!(args(None)[6], "~");
    }

    #[test]
    fn git_bash_gets_login_emulation() {
        let shell = Shell { id: "gitbash".into(), name: "Git Bash".into(), program: "bash.exe".into(), launch: Launch::GitBash };
        let cmd = command_for(&shell, None, None, Some(Path::new("/tmp/kiln-int")));
        let argv: Vec<String> = cmd.get_argv().iter().map(|a| a.to_string_lossy().into_owned()).collect();
        assert_eq!(argv, vec!["bash.exe", "--rcfile", "/tmp/kiln-int/kiln.bash", "-i"]);
        assert_eq!(cmd.get_env("KILN_LOGIN").map(|v| v.to_string_lossy().into_owned()).as_deref(), Some("1"));
    }

    fn argv_of(shell: &Shell, dir: Option<&Path>) -> Vec<String> {
        command_for(shell, Some("/tmp"), Some("/tmp".into()), dir)
            .get_argv()
            .iter()
            .map(|a| a.to_string_lossy().into_owned())
            .collect()
    }

    /// Regression: bash rejects `-i --rcfile x` ("--: invalid option"), so no
    /// short option may come before a long one, for any shell on any OS.
    #[test]
    fn long_options_precede_short_options_for_every_shell() {
        let dir = Path::new("/tmp/kiln-int");
        let mk = |id: &str, prog: &str, launch: Launch| Shell { id: id.into(), name: id.into(), program: prog.into(), launch };
        let shells = [
            mk("/bin/bash", "/bin/bash", Launch::Native),
            mk("gitbash", r"C:\Program Files\Git\bin\bash.exe", Launch::GitBash),
            mk("/bin/zsh", "/bin/zsh", Launch::Native),
            mk("/usr/bin/fish", "/usr/bin/fish", Launch::Native),
            mk("pwsh", r"C:\Program Files\PowerShell\7\pwsh.exe", Launch::Native),
            mk("powershell", "powershell.exe", Launch::Native),
            mk("cmd", "cmd.exe", Launch::Native),
            mk("wsl:Ubuntu", "wsl.exe", Launch::Wsl("Ubuntu".into())),
        ];
        for sh in &shells {
            for integ in [Some(dir), None] {
                let argv = argv_of(sh, integ);
                let is_bash = integration::detect(&sh.program) == ShellKind::Bash;
                if is_bash {
                    let long = argv.iter().position(|a| a.starts_with("--"));
                    let short = argv.iter().skip(1).position(|a| a.starts_with('-') && !a.starts_with("--"));
                    if let (Some(l), Some(s)) = (long, short) {
                        assert!(l < s + 1, "{}: short option before long option: {argv:?}", sh.id);
                    }
                    assert!(!argv.iter().any(|a| a == "--"), "{argv:?}");
                }
                // Never an empty program or empty arguments.
                assert!(argv.iter().all(|a| !a.is_empty()), "{}: {argv:?}", sh.id);
            }
        }
    }

    #[test]
    fn bash_args_per_shell() {
        let dir = Some(Path::new("/tmp/kiln-int"));
        let native = Shell { id: "/bin/bash".into(), name: "bash".into(), program: "/bin/bash".into(), launch: Launch::Native };
        assert_eq!(argv_of(&native, dir), vec!["/bin/bash", "--rcfile", "/tmp/kiln-int/kiln.bash"]);
        assert_eq!(argv_of(&native, None), vec!["/bin/bash"]);
        let gb = Shell { id: "gitbash".into(), name: "Git Bash".into(), program: "bash.exe".into(), launch: Launch::GitBash };
        assert_eq!(argv_of(&gb, None), vec!["bash.exe", "-i"]);
        let ps = Shell { id: "pwsh".into(), name: "PowerShell".into(), program: "pwsh.exe".into(), launch: Launch::Native };
        let a = argv_of(&ps, dir);
        assert_eq!(&a[..4], ["pwsh.exe", "-NoLogo", "-NoExit", "-EncodedCommand"]);
        let cmdsh = Shell { id: "cmd".into(), name: "cmd".into(), program: "cmd.exe".into(), launch: Launch::Native };
        assert_eq!(argv_of(&cmdsh, dir), vec!["cmd.exe"]);
    }

    /// Run the exact args we build for bash under a real bash: it must accept them.
    #[cfg(unix)]
    #[test]
    fn real_bash_accepts_gitbash_args() {
        let Some(bash) = path_lookup("bash") else { return };
        let sh = Shell { id: "gitbash".into(), name: "Git Bash".into(), program: bash, launch: Launch::GitBash };
        let argv = argv_of(&sh, Some(Path::new("/tmp/kiln-int")));
        let out = std::process::Command::new(&argv[0])
            .args(&argv[1..])
            .arg("-c")
            .arg("true")
            .output()
            .unwrap();
        let err = String::from_utf8_lossy(&out.stderr);
        assert!(!err.contains("invalid option"), "{argv:?}: {err}");
    }

    #[test]
    fn cmd_gets_cwd_reporting_prompt() {
        let shell = Shell { id: "cmd".into(), name: "Command Prompt".into(), program: r"C:\Windows\System32\cmd.exe".into(), launch: Launch::Native };
        let cmd = command_for(&shell, None, None, Some(Path::new("/tmp/kiln-int")));
        let prompt = cmd.get_env("PROMPT").map(|v| v.to_string_lossy().into_owned()).unwrap();
        assert!(prompt.starts_with("$e]9;9;$P$e\\"), "{prompt}");
    }

    /// Run the WSL launcher script the way `wsl.exe --exec sh` would: it must
    /// land in the requested directory (or home) with the cwd hook active.
    #[cfg(unix)]
    #[test]
    fn wsl_launcher_starts_shell_in_dir_with_hook() {
        use portable_pty::{native_pty_system, PtySize};
        use std::{io::Read, time::{Duration, Instant}};
        let Some(bash) = path_lookup("bash") else { return };
        let root = std::env::temp_dir().join(format!("kiln-wsl-{}", std::process::id()));
        let target = root.join("start here");
        let home = root.join("home");
        std::fs::create_dir_all(&target).unwrap();
        std::fs::create_dir_all(&home).unwrap();
        let scripts = root.join("scripts");
        integration::install_scripts(&scripts).unwrap();
        let gone_child = target.join("gone").join("deeper");
        for (arg, expect) in [
            (target.display().to_string(), &target),
            // A deleted directory falls back to its nearest existing parent...
            (gone_child.display().to_string(), &target),
            // ...and when nothing sensible is left, to home.
            ("/does/not/exist".to_string(), &home),
        ] {
            let pair = native_pty_system()
                .openpty(PtySize { rows: 24, cols: 80, pixel_width: 0, pixel_height: 0 })
                .unwrap();
            let mut cmd = CommandBuilder::new("sh");
            cmd.arg(scripts.join("kiln-wsl.sh"));
            cmd.arg(arg);
            cmd.arg(&scripts);
            cmd.env("HOME", &home);
            cmd.env("SHELL", &bash);
            cmd.env("TERM", "xterm-256color");
            let mut child = pair.slave.spawn_command(cmd).unwrap();
            drop(pair.slave);
            let mut reader = pair.master.try_clone_reader().unwrap();
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let mut buf = [0u8; 4096];
                while let Ok(n) = reader.read(&mut buf) {
                    if n == 0 || tx.send(buf[..n].to_vec()).is_err() {
                        break;
                    }
                }
            });
            let want = format!("{}\x07", expect.display()).replace(' ', "%20");
            let mut seen = Vec::new();
            let deadline = Instant::now() + Duration::from_secs(15);
            let mut ok = false;
            while Instant::now() < deadline && !ok {
                if let Ok(c) = rx.recv_timeout(Duration::from_millis(200)) {
                    seen.extend(c);
                    ok = String::from_utf8_lossy(&seen).contains(&want);
                }
            }
            let _ = child.kill();
            assert!(ok, "expected OSC 7 {want}; saw {:?}", String::from_utf8_lossy(&seen));
        }
    }

    #[cfg(not(windows))]
    #[test]
    fn detects_something_on_this_machine() {
        let list = detect_all();
        assert!(!list.is_empty());
        assert!(pick_default(&list, env_shell().as_deref()).is_some());
    }
}

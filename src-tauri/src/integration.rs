//! Shell integration: makes shells report their working directory to Kiln via
//! OSC 7 at every prompt, without touching the user's own dotfiles. Each shell
//! loads its normal startup files first; Kiln's hook is added afterwards.

use base64::{engine::general_purpose::STANDARD, Engine};
use portable_pty::CommandBuilder;
use std::{fs, io, path::{Path, PathBuf}};

const BASH: &str = include_str!("../shell-integration/kiln.bash");
const ZSHENV: &str = include_str!("../shell-integration/zsh/.zshenv");
const ZSHRC: &str = include_str!("../shell-integration/zsh/.zshrc");
const FISH: &str = include_str!("../shell-integration/kiln.fish");
const PWSH: &str = include_str!("../shell-integration/kiln.ps1");
const WSL: &str = include_str!("../shell-integration/kiln-wsl.sh");

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum ShellKind {
    Bash,
    Zsh,
    Fish,
    PowerShell,
    /// cmd.exe: no hook mechanism, so its prompt string reports the cwd (OSC 9;9).
    Cmd,
    Other,
}

pub fn detect(shell: &str) -> ShellKind {
    let name = shell
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(shell)
        .to_ascii_lowercase();
    let name = name.strip_suffix(".exe").unwrap_or(&name);
    match name {
        "bash" => ShellKind::Bash,
        "zsh" => ShellKind::Zsh,
        "fish" => ShellKind::Fish,
        "pwsh" | "powershell" => ShellKind::PowerShell,
        "cmd" => ShellKind::Cmd,
        _ => ShellKind::Other,
    }
}

/// Write the integration scripts under `dir`, replacing stale copies.
pub fn install_scripts(dir: &Path) -> io::Result<()> {
    fs::create_dir_all(dir.join("zsh"))?;
    write_if_changed(&dir.join("kiln.bash"), BASH)?;
    write_if_changed(&dir.join("kiln.fish"), FISH)?;
    write_if_changed(&dir.join("kiln-wsl.sh"), WSL)?;
    write_if_changed(&dir.join("zsh").join(".zshenv"), ZSHENV)?;
    write_if_changed(&dir.join("zsh").join(".zshrc"), ZSHRC)?;
    Ok(())
}

fn write_if_changed(path: &Path, content: &str) -> io::Result<()> {
    // These run under bash/zsh/fish/sh, which choke on CRLF; a Windows checkout
    // may have converted the line endings of the embedded copies.
    let content = content.replace("\r\n", "\n");
    if fs::read_to_string(path).ok().as_deref() != Some(content.as_str()) {
        fs::write(path, content)?;
    }
    Ok(())
}

/// PowerShell takes the script as an encoded command (UTF-16LE, base64) so that
/// execution-policy settings and quoting rules cannot get in the way.
fn pwsh_encoded() -> String {
    let bytes: Vec<u8> = PWSH.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    STANDARD.encode(bytes)
}

/// Configure `cmd` so the shell reports its cwd. Scripts must already be
/// installed in `dir` (see `install_scripts`).
pub fn apply(kind: ShellKind, cmd: &mut CommandBuilder, dir: &Path) {
    let path = |p: &str| -> PathBuf { dir.join(p) };
    match kind {
        ShellKind::Bash => {
            cmd.arg("--rcfile");
            cmd.arg(path("kiln.bash"));
        }
        ShellKind::Zsh => {
            if let Ok(orig) = std::env::var("ZDOTDIR") {
                cmd.env("KILN_ORIG_ZDOTDIR", orig);
            }
            cmd.env("ZDOTDIR", dir.join("zsh"));
        }
        ShellKind::Fish => {
            cmd.arg("--init-command");
            cmd.arg(format!("source '{}'", path("kiln.fish").display()));
        }
        ShellKind::PowerShell => {
            cmd.arg("-NoLogo");
            cmd.arg("-NoExit");
            cmd.arg("-EncodedCommand");
            cmd.arg(pwsh_encoded());
        }
        ShellKind::Cmd => {
            cmd.env("PROMPT", crate::shells::cmd_prompt(std::env::var("PROMPT").ok().as_deref()));
        }
        ShellKind::Other => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use portable_pty::{native_pty_system, PtySize};
    use std::{io::Read, time::{Duration, Instant}};

    #[test]
    fn detects_shells() {
        assert_eq!(detect("/bin/bash"), ShellKind::Bash);
        assert_eq!(detect("/usr/bin/zsh"), ShellKind::Zsh);
        assert_eq!(detect("/usr/bin/fish"), ShellKind::Fish);
        assert_eq!(detect(r"C:\Program Files\PowerShell\7\pwsh.exe"), ShellKind::PowerShell);
        assert_eq!(detect("powershell.exe"), ShellKind::PowerShell);
        assert_eq!(detect(r"C:\Windows\System32\cmd.exe"), ShellKind::Cmd);
        assert_eq!(detect("/bin/dash"), ShellKind::Other);
    }

    #[test]
    fn pwsh_command_is_utf16_base64() {
        let decoded = STANDARD.decode(pwsh_encoded()).unwrap();
        let units: Vec<u16> = decoded.chunks(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        assert_eq!(String::from_utf16(&units).unwrap(), PWSH);
    }

    /// Spawn a real shell under a pty, `cd` somewhere, and expect an OSC 7 for it.
    fn osc7_roundtrip(shell: &str, kind: ShellKind) {
        if which(shell).is_none() {
            eprintln!("skipping: {shell} not installed");
            return;
        }
        let root = std::env::temp_dir().join(format!("kiln-int-{}-{}", shell, std::process::id()));
        let target = root.join("dir with space");
        fs::create_dir_all(&target).unwrap();
        let scripts = root.join("scripts");
        install_scripts(&scripts).unwrap();
        let home = root.join("home");
        fs::create_dir_all(&home).unwrap();

        let pair = native_pty_system()
            .openpty(PtySize { rows: 24, cols: 80, pixel_width: 0, pixel_height: 0 })
            .unwrap();
        let mut cmd = CommandBuilder::new(shell);
        cmd.env("HOME", &home);
        cmd.env("TERM", "xterm-256color");
        cmd.cwd(&home);
        apply(kind, &mut cmd, &scripts);
        let mut child = pair.slave.spawn_command(cmd).unwrap();
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().unwrap();
        let mut writer = pair.master.take_writer().unwrap();
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            while let Ok(n) = reader.read(&mut buf) {
                if n == 0 || tx.send(buf[..n].to_vec()).is_err() {
                    break;
                }
            }
        });
        use std::io::Write;
        let mut seen = Vec::new();
        let mut sent = false;
        let mut answered_compinit = false;
        let home_osc = format!("{}\x07", home.display());
        let expected = format!("{}", target.display()).replace(' ', "%20");
        let deadline = Instant::now() + Duration::from_secs(20);
        let mut found = false;
        while Instant::now() < deadline {
            if let Ok(chunk) = rx.recv_timeout(Duration::from_millis(200)) {
                seen.extend(chunk);
                let text = String::from_utf8_lossy(&seen);
                // A distro-wide zshrc may run compinit, which asks about the
                // temp dirs used here; accept so startup can continue.
                if !answered_compinit && text.contains("continue [y] or abort compinit [n]?") {
                    writer.write_all(b"y\n").unwrap();
                    answered_compinit = true;
                }
                // The first prompt reports the starting directory; once it is
                // up the shell is ready to take input.
                if !sent && text.contains(&home_osc) {
                    writeln!(writer, "cd '{}'", target.display()).unwrap();
                    sent = true;
                }
                if text.contains(&format!("{expected}\x07")) {
                    found = true;
                    break;
                }
            }
        }
        let _ = child.kill();
        assert!(found, "{shell}: no OSC 7 for {expected}; saw {:?}", String::from_utf8_lossy(&seen));
    }

    fn which(exe: &str) -> Option<PathBuf> {
        std::env::var_os("PATH")
            .and_then(|p| std::env::split_paths(&p).map(|d| d.join(exe)).find(|f| f.is_file()))
    }

    #[test]
    fn bash_reports_cwd() {
        osc7_roundtrip("bash", ShellKind::Bash);
    }

    #[test]
    fn zsh_reports_cwd() {
        osc7_roundtrip("zsh", ShellKind::Zsh);
    }

    #[test]
    fn fish_reports_cwd() {
        osc7_roundtrip("fish", ShellKind::Fish);
    }
}

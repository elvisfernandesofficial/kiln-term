//! Command history search support: reads the shells' own history files so
//! history from before Kiln (and from other terminals) is searchable too.

use std::{
    collections::HashSet,
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    time::SystemTime,
};

/// Only the tail of a history file is read; recent commands are what matter.
const MAX_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Clone, Copy)]
enum Format {
    Plain,
    Zsh,
    Fish,
}

fn read_tail(path: &Path) -> Option<String> {
    let mut f = fs::File::open(path).ok()?;
    let len = f.metadata().ok()?.len();
    if len > MAX_BYTES {
        f.seek(SeekFrom::Start(len - MAX_BYTES)).ok()?;
    }
    let mut buf = Vec::new();
    f.read_to_end(&mut buf).ok()?;
    Some(String::from_utf8_lossy(&buf).into_owned())
}

/// Parse a history file's text into commands, oldest first.
fn parse(text: &str, format: Format) -> Vec<String> {
    let mut out = Vec::new();
    match format {
        Format::Plain => {
            out.extend(
                text.lines()
                    .filter(|l| !l.trim().is_empty() && !is_bash_timestamp(l))
                    .map(str::to_string),
            );
        }
        Format::Zsh => {
            // Extended format is ": <epoch>:<secs>;<command>"; multi-line
            // commands continue on following lines ending with a backslash.
            let mut pending: Option<String> = None;
            for line in text.lines() {
                let body = match pending.take() {
                    Some(mut p) => {
                        p.push('\n');
                        p.push_str(line);
                        p
                    }
                    None => match line.strip_prefix(": ").and_then(|r| r.split_once(';')) {
                        Some((_, cmd)) => cmd.to_string(),
                        None => line.to_string(),
                    },
                };
                if body.ends_with('\\') {
                    pending = Some(body[..body.len() - 1].to_string());
                } else if !body.trim().is_empty() {
                    out.push(body);
                }
            }
        }
        Format::Fish => {
            out.extend(text.lines().filter_map(|l| {
                l.strip_prefix("- cmd: ")
                    .map(|c| c.replace("\\n", "\n").replace("\\\\", "\\"))
            }));
        }
    }
    out
}

fn is_bash_timestamp(line: &str) -> bool {
    line.starts_with('#') && line[1..].chars().all(|c| c.is_ascii_digit()) && line.len() > 1
}

fn candidates() -> Vec<(PathBuf, Format)> {
    let mut v = Vec::new();
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).map(PathBuf::from);
    if let Some(h) = &home {
        let zsh = std::env::var_os("HISTFILE").map(PathBuf::from).unwrap_or_else(|| h.join(".zsh_history"));
        v.push((zsh, Format::Zsh));
        v.push((h.join(".bash_history"), Format::Plain));
        v.push((h.join(".local/share/fish/fish_history"), Format::Fish));
    }
    if let Some(xdg) = std::env::var_os("XDG_DATA_HOME").map(PathBuf::from) {
        v.push((xdg.join("fish/fish_history"), Format::Fish));
    }
    if let Some(appdata) = std::env::var_os("APPDATA").map(PathBuf::from) {
        v.push((
            appdata.join("Microsoft/Windows/PowerShell/PSReadLine/ConsoleHost_history.txt"),
            Format::Plain,
        ));
    }
    v
}

/// Merge several files' commands (older files first), newest first, deduplicated.
fn merge(mut sources: Vec<(SystemTime, Vec<String>)>, limit: usize) -> Vec<String> {
    sources.sort_by_key(|(t, _)| *t);
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for cmd in sources.into_iter().flat_map(|(_, c)| c).rev() {
        let trimmed = cmd.trim().to_string();
        if !trimmed.is_empty() && seen.insert(trimmed.clone()) {
            out.push(trimmed);
            if out.len() >= limit {
                break;
            }
        }
    }
    out
}

#[tauri::command]
pub fn history_load(limit: Option<usize>) -> Vec<String> {
    let sources = candidates()
        .into_iter()
        .filter_map(|(path, format)| {
            let modified = fs::metadata(&path).ok()?.modified().ok()?;
            Some((modified, parse(&read_tail(&path)?, format)))
        })
        .collect();
    merge(sources, limit.unwrap_or(5000))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn parses_bash_with_timestamps() {
        let t = "#1700000000\nls -la\n#1700000001\ncd /tmp\n\n";
        assert_eq!(parse(t, Format::Plain), vec!["ls -la", "cd /tmp"]);
    }

    #[test]
    fn parses_zsh_extended_and_multiline() {
        let t = ": 1700000000:0;git status\n: 1700000001:0;echo a \\\nb\nplain line\n";
        assert_eq!(parse(t, Format::Zsh), vec!["git status", "echo a \nb", "plain line"]);
    }

    #[test]
    fn parses_fish() {
        let t = "- cmd: ls\n  when: 1700000000\n- cmd: echo a\\nb\n  when: 1\n";
        assert_eq!(parse(t, Format::Fish), vec!["ls", "echo a\nb"]);
    }

    #[test]
    fn merge_dedupes_newest_first() {
        let base = SystemTime::UNIX_EPOCH;
        let a = (base + Duration::from_secs(1), vec!["one".to_string(), "two".to_string()]);
        let b = (base + Duration::from_secs(2), vec!["two".to_string(), "three".to_string()]);
        assert_eq!(merge(vec![b, a], 10), vec!["three", "two", "one"]);
        assert_eq!(merge(vec![(base, vec!["x".into(), "y".into()])], 1), vec!["y"]);
    }
}

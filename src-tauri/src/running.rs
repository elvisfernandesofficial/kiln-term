//! Which programs are still running inside a terminal. Used to warn before a
//! workspace is closed. Best effort: it looks at the processes started by the
//! shell (its descendants), so a shell sitting at an empty prompt reports none.

use serde::Serialize;
use std::collections::{HashMap, HashSet};

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Proc {
    pub pid: u32,
    pub name: String,
    /// Full command line (may be empty when the OS hides it).
    pub cmd: String,
}

#[derive(Clone, Debug)]
pub struct Row {
    pub pid: u32,
    pub parent: Option<u32>,
    pub name: String,
    pub cmd: String,
}

/// Helper processes that every Windows console has; never worth warning about.
fn is_noise(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    matches!(n.as_str(), "conhost.exe" | "openconsole.exe" | "conhost" | "openconsole")
}

/// Every process below `root` in the process tree, nearest first, without `root` itself.
pub fn descendants(table: &[Row], root: u32) -> Vec<Proc> {
    let mut kids: HashMap<u32, Vec<&Row>> = HashMap::new();
    for r in table {
        if let Some(p) = r.parent {
            kids.entry(p).or_default().push(r);
        }
    }
    let mut seen: HashSet<u32> = HashSet::from([root]);
    let mut queue = vec![root];
    let mut out = Vec::new();
    while !queue.is_empty() {
        let mut next = Vec::new();
        for p in queue {
            for r in kids.get(&p).into_iter().flatten() {
                if !seen.insert(r.pid) {
                    continue;
                }
                next.push(r.pid);
                if !is_noise(&r.name) {
                    out.push(Proc { pid: r.pid, name: r.name.clone(), cmd: r.cmd.clone() });
                }
            }
        }
        queue = next;
    }
    out
}

pub fn snapshot() -> Vec<Row> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let Ok(mut sys) = System::new() else { return Vec::new() };
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_cmd(UpdateKind::Always),
    );
    sys.processes()
        .iter()
        .map(|(pid, p)| Row {
            pid: pid.as_u32(),
            parent: p.parent().map(|x| x.as_u32()),
            name: p.name().to_string_lossy().into_owned(),
            cmd: p.cmd().iter().map(|s| s.to_string_lossy()).collect::<Vec<_>>().join(" "),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(pid: u32, parent: u32, name: &str) -> Row {
        Row { pid, parent: Some(parent), name: name.into(), cmd: name.into() }
    }

    #[test]
    fn finds_nested_children_and_skips_console_helpers() {
        let t = vec![
            row(10, 1, "shell"),
            row(11, 10, "conhost.exe"),
            row(12, 10, "npm"),
            row(13, 12, "node"),
            row(99, 1, "other"),
        ];
        let names: Vec<_> = descendants(&t, 10).into_iter().map(|p| p.name).collect();
        assert_eq!(names, vec!["npm", "node"]);
    }

    #[test]
    fn idle_shell_has_none_and_cycles_terminate() {
        let t = vec![row(10, 1, "shell"), row(5, 6, "a"), row(6, 5, "b")];
        assert!(descendants(&t, 10).is_empty());
        assert_eq!(descendants(&t, 5).len(), 1);
    }
}

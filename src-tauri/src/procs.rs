//! Running-processes panel: what Kiln started, what else is running, and how
//! busy the machine is. Everything is read locally with the `sysinfo` crate;
//! nothing is sent anywhere.
//!
//! Also exposes `under()` / `procs_under`, which close-workspace uses to warn
//! "these programs are still running in this workspace".

use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    sync::Mutex,
    time::{Duration, Instant},
};
use sysinfo::{
    CpuRefreshKind, DiskRefreshKind, Disks, Gpus, MemoryRefreshKind, Pid, ProcessRefreshKind,
    ProcessesToUpdate, RefreshKind, System, UpdateKind, MINIMUM_CPU_UPDATE_INTERVAL,
};

use crate::pty::PtyState;

/// Process lists older than this are refreshed twice (CPU % needs two readings).
const STALE: Duration = Duration::from_secs(5);
/// Disks change slowly and touching them can wake sleeping drives.
const DISK_EVERY: Duration = Duration::from_secs(10);

pub struct Monitor {
    sys: System,
    disks: Disks,
    last_procs: Option<Instant>,
    last_disks: Option<Instant>,
}

pub struct ProcState(Mutex<Option<Monitor>>);

impl Default for ProcState {
    fn default() -> Self {
        ProcState(Mutex::new(None))
    }
}

fn new_monitor() -> Result<Monitor, String> {
    let sys = System::new_with_specifics(
        RefreshKind::nothing()
            .with_cpu(CpuRefreshKind::nothing().with_usage())
            .with_memory(MemoryRefreshKind::nothing().with_ram().with_swap()),
    )
    .map_err(|e| e.to_string())?;
    Ok(Monitor { sys, disks: Disks::new().map_err(|e| e.to_string())?, last_procs: None, last_disks: None })
}

fn refresh_procs(sys: &mut System) {
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_cpu().with_memory().with_exe(UpdateKind::OnlyIfNotSet),
    );
}

impl Monitor {
    /// Bring the numbers up to date. `fresh` forces a full two-step reading.
    fn refresh(&mut self) {
        let stale = self.last_procs.map_or(true, |t| t.elapsed() > STALE);
        if stale {
            // First reading after the panel opened: take a baseline, wait the
            // minimum interval, then read again so CPU % is real, not zero.
            refresh_procs(&mut self.sys);
            self.sys.refresh_cpu_usage();
            std::thread::sleep(MINIMUM_CPU_UPDATE_INTERVAL);
        }
        refresh_procs(&mut self.sys);
        self.sys.refresh_cpu_usage();
        self.sys.refresh_memory_specifics(MemoryRefreshKind::nothing().with_ram().with_swap());
        self.last_procs = Some(Instant::now());
        if self.last_disks.map_or(true, |t| t.elapsed() > DISK_EVERY) {
            self.disks.refresh_specifics(true, DiskRefreshKind::nothing().with_storage());
            self.last_disks = Some(Instant::now());
        }
    }
}

#[derive(Clone, Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProcRow {
    pub pid: u32,
    pub parent: Option<u32>,
    pub name: String,
    /// Share of the whole machine, 0 to 100 (like Task Manager).
    pub cpu: f32,
    /// Resident memory in bytes.
    pub mem: u64,
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct KilnGroup {
    /// The terminal (pty) these processes belong to.
    pub pty_id: String,
    /// The shell's own process id.
    pub pid: u32,
    /// The shell first, then everything it started.
    pub procs: Vec<ProcRow>,
    /// True when something other than the shell (and Windows console helpers) is running.
    pub busy: bool,
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DiskRow {
    pub name: String,
    pub mount: String,
    pub total: u64,
    pub free: u64,
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GpuRow {
    pub name: String,
    /// 0 to 100, when the driver reports it.
    pub usage: Option<f32>,
    pub mem_used: Option<u64>,
    pub mem_total: Option<u64>,
}

/// Read the graphics cards. Done fresh on each reading (not kept in the shared
/// state, because the handle is not safe to move between threads); a machine
/// without GPU support just gets an empty list.
fn gpu_rows() -> Vec<GpuRow> {
    let Ok(gpus) = Gpus::new_with_refreshed_list() else { return Vec::new() };
    gpus.iter()
        .map(|g| GpuRow {
            name: [g.vendor(), g.model()].into_iter().flatten().collect::<Vec<_>>().join(" ").trim().to_string(),
            usage: g.usage().map(|u| u.clamp(0.0, 100.0)),
            mem_used: g.used_memory(),
            mem_total: g.total_memory().filter(|t| *t > 0),
        })
        .map(|mut r| {
            if r.name.is_empty() {
                r.name = "Graphics card".into();
            }
            r
        })
        .collect()
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub cpu: f32,
    pub cpu_count: usize,
    pub mem_used: u64,
    pub mem_total: u64,
    pub swap_used: u64,
    pub swap_total: u64,
    pub disks: Vec<DiskRow>,
    pub gpus: Vec<GpuRow>,
    pub kiln: Vec<KilnGroup>,
    pub others: Vec<ProcRow>,
    /// Other processes that match the search (before the limit).
    pub others_matched: usize,
    /// All other processes.
    pub others_total: usize,
}

/// Console helper programs Windows runs next to a shell; they are not "work".
fn is_helper(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    n == "conhost.exe" || n == "openconsole.exe" || n == "conhost" || n == "openconsole"
}

/// `root` plus everything below it, parents before children. Safe against
/// loops and reused pids.
pub fn descendants(root: u32, edges: &[(u32, Option<u32>)]) -> Vec<u32> {
    let mut kids: HashMap<u32, Vec<u32>> = HashMap::new();
    for (pid, parent) in edges {
        if let Some(p) = parent {
            if p != pid {
                kids.entry(*p).or_default().push(*pid);
            }
        }
    }
    for v in kids.values_mut() {
        v.sort_unstable();
    }
    let mut seen = HashSet::from([root]);
    let mut out = vec![root];
    let mut i = 0;
    while i < out.len() {
        if let Some(list) = kids.get(&out[i]) {
            for k in list {
                if seen.insert(*k) {
                    out.push(*k);
                }
            }
        }
        i += 1;
    }
    out
}

fn edges(sys: &System) -> Vec<(u32, Option<u32>)> {
    sys.processes().iter().filter(|(_, pr)| pr.thread_kind().is_none()).map(|(p, pr)| (p.as_u32(), pr.parent().map(|x| x.as_u32()))).collect()
}

fn row(sys: &System, pid: u32, cpus: f32) -> Option<ProcRow> {
    let p = sys.process(Pid::from_u32(pid))?;
    Some(ProcRow {
        pid,
        parent: p.parent().map(|x| x.as_u32()),
        name: p.name().to_string_lossy().into_owned(),
        cpu: (p.cpu_usage() / cpus).clamp(0.0, 100.0),
        mem: p.memory(),
    })
}

fn cpu_count(sys: &System) -> f32 {
    (sys.cpus().len().max(1)) as f32
}

/// The processes of each terminal in `roots` (pty id, shell pid), shell first.
/// Terminals whose shell is gone are left out.
pub fn under(sys: &System, roots: &[(String, u32)]) -> Vec<KilnGroup> {
    let e = edges(sys);
    let cpus = cpu_count(sys);
    let mut claimed = HashSet::new();
    let mut out = Vec::new();
    for (id, root) in roots {
        if sys.process(Pid::from_u32(*root)).is_none() {
            continue;
        }
        let procs: Vec<ProcRow> = descendants(*root, &e)
            .into_iter()
            .filter(|p| claimed.insert(*p))
            .filter_map(|p| row(sys, p, cpus))
            .collect();
        let busy = procs.iter().skip(1).any(|p| !is_helper(&p.name));
        out.push(KilnGroup { pty_id: id.clone(), pid: *root, procs, busy });
    }
    out
}

/// Sort and trim the "other processes" list.
pub fn pick_others(mut rows: Vec<ProcRow>, query: &str, sort: &str, limit: usize) -> (Vec<ProcRow>, usize) {
    let q = query.trim().to_lowercase();
    if !q.is_empty() {
        rows.retain(|r| r.name.to_lowercase().contains(&q) || r.pid.to_string() == q);
    }
    match sort {
        "mem" => rows.sort_by(|a, b| b.mem.cmp(&a.mem).then(a.pid.cmp(&b.pid))),
        "name" => rows.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()).then(a.pid.cmp(&b.pid))),
        "pid" => rows.sort_by_key(|r| r.pid),
        _ => rows.sort_by(|a, b| b.cpu.partial_cmp(&a.cpu).unwrap_or(std::cmp::Ordering::Equal).then(b.mem.cmp(&a.mem))),
    }
    let matched = rows.len();
    rows.truncate(limit);
    (rows, matched)
}

fn disk_rows(disks: &Disks) -> Vec<DiskRow> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for d in disks.iter() {
        let mount = d.mount_point().to_string_lossy().into_owned();
        let total = d.total_space();
        if total == 0 || d.file_system().to_string_lossy().to_lowercase().contains("tmpfs") {
            continue;
        }
        // Pseudo mounts on Linux/macOS, and macOS's system volumes that share one container.
        if cfg!(unix)
            && ["/sys", "/proc", "/dev", "/run", "/snap", "/boot", "/System/Volumes/"]
                .iter()
                .any(|p| mount.starts_with(p) && mount != "/System/Volumes/Data")
        {
            continue;
        }
        if !seen.insert((d.name().to_string_lossy().into_owned(), total)) {
            continue;
        }
        out.push(DiskRow {
            name: d.name().to_string_lossy().into_owned(),
            mount,
            total,
            free: d.available_space(),
        });
    }
    out.sort_by(|a, b| a.mount.cmp(&b.mount));
    out
}

fn with_monitor<T>(state: &ProcState, f: impl FnOnce(&mut Monitor) -> T) -> Result<T, String> {
    let mut guard = state.0.lock().map_err(|_| "process monitor is unavailable".to_string())?;
    if guard.is_none() {
        *guard = Some(new_monitor()?);
    }
    Ok(f(guard.as_mut().unwrap()))
}

/// One reading for the panel. Called every ~2 s while the panel is open.
#[tauri::command]
pub async fn procs_snapshot(
    app: tauri::AppHandle,
    query: String,
    sort: String,
    limit: usize,
) -> Result<Snapshot, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri::Manager;
        let procs = app.state::<ProcState>();
        let ptys = app.state::<PtyState>();
        let roots = ptys.roots();
        with_monitor(&procs, |m| {
            m.refresh();
            let kiln = under(&m.sys, &roots);
            let mine: HashSet<u32> = kiln.iter().flat_map(|g| g.procs.iter().map(|p| p.pid)).collect();
            let cpus = cpu_count(&m.sys);
            let all: Vec<ProcRow> = m
                .sys
                .processes()
                .iter()
                // Linux lists threads as if they were processes; they are not.
                .filter(|(_, pr)| pr.thread_kind().is_none())
                .map(|(p, _)| p.as_u32())
                .filter(|p| !mine.contains(p) && *p != 0)
                .filter_map(|p| row(&m.sys, p, cpus))
                .collect();
            let others_total = all.len();
            let (others, others_matched) = pick_others(all, &query, &sort, limit.clamp(1, 1000));
            Snapshot {
                cpu: m.sys.global_cpu_usage().clamp(0.0, 100.0),
                cpu_count: m.sys.cpus().len(),
                mem_used: m.sys.used_memory(),
                mem_total: m.sys.total_memory(),
                swap_used: m.sys.used_swap(),
                swap_total: m.sys.total_swap(),
                disks: disk_rows(&m.disks),
                gpus: gpu_rows(),
                kiln,
                others,
                others_matched,
                others_total,
            }
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// What is still running in the given terminals. Used by the close-workspace
/// warning: pass the pty ids of every pane in the workspace; a group with
/// `busy: true` has programs running besides the shell.
#[tauri::command]
pub async fn procs_under(app: tauri::AppHandle, pty_ids: Vec<String>) -> Result<Vec<KilnGroup>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri::Manager;
        let procs = app.state::<ProcState>();
        let roots = app.state::<PtyState>().roots_for(&pty_ids);
        with_monitor(&procs, |m| {
            refresh_procs(&mut m.sys);
            under(&m.sys, &roots)
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Stop one process that Kiln started. Refuses anything that is not inside a
/// Kiln terminal's process tree, so it can never end other programs.
#[tauri::command]
pub async fn procs_stop(app: tauri::AppHandle, pid: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri::Manager;
        let procs = app.state::<ProcState>();
        let roots = app.state::<PtyState>().roots();
        with_monitor(&procs, |m| {
            refresh_procs(&mut m.sys);
            let kiln = under(&m.sys, &roots);
            if !kiln.iter().any(|g| g.procs.iter().any(|p| p.pid == pid)) {
                return Err("That process was not started by Kiln, so Kiln will not stop it.".to_string());
            }
            match m.sys.process(Pid::from_u32(pid)) {
                Some(p) if p.kill() => {
                    crate::log::write(&format!("stopped process pid={pid} from the processes panel"));
                    Ok(())
                }
                Some(_) => Err("The system refused to stop that process.".to_string()),
                None => Ok(()),
            }
        })?
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(pid: u32, name: &str, cpu: f32, mem: u64) -> ProcRow {
        ProcRow { pid, parent: None, name: name.into(), cpu, mem }
    }

    #[test]
    fn descendants_walks_the_tree_in_order() {
        let e = [(1, None), (10, Some(1)), (11, Some(10)), (12, Some(1)), (99, Some(98))];
        assert_eq!(descendants(1, &e), vec![1, 10, 12, 11]);
        assert_eq!(descendants(98, &e), vec![98, 99]);
        assert_eq!(descendants(5, &e), vec![5]);
    }

    #[test]
    fn descendants_survives_loops_and_self_parents() {
        let e = [(1, Some(2)), (2, Some(1)), (3, Some(3))];
        assert_eq!(descendants(1, &e), vec![1, 2]);
        assert_eq!(descendants(3, &e), vec![3]);
    }

    #[test]
    fn others_filter_sort_and_limit() {
        let rows = vec![r(1, "node", 5.0, 100), r(2, "Chrome", 20.0, 900), r(3, "code", 1.0, 500)];
        let (v, n) = pick_others(rows.clone(), "", "cpu", 2);
        assert_eq!((v.iter().map(|x| x.pid).collect::<Vec<_>>(), n), (vec![2, 1], 3));
        let (v, _) = pick_others(rows.clone(), "", "mem", 3);
        assert_eq!(v.iter().map(|x| x.pid).collect::<Vec<_>>(), vec![2, 3, 1]);
        let (v, n) = pick_others(rows.clone(), "CHR", "cpu", 10);
        assert_eq!((v.len(), n), (1, 1));
        let (v, _) = pick_others(rows.clone(), "3", "cpu", 10);
        assert_eq!(v[0].pid, 3);
        let (v, _) = pick_others(rows, "", "name", 10);
        assert_eq!(v[0].name, "Chrome");
    }

    #[test]
    fn console_helpers_do_not_count_as_busy() {
        assert!(is_helper("conhost.exe") && is_helper("OpenConsole.exe"));
        assert!(!is_helper("node.exe"));
    }

    #[test]
    fn reads_this_very_process() {
        let mut m = new_monitor().unwrap();
        m.refresh();
        assert!(m.sys.total_memory() > 0);
        let me = std::process::id();
        let groups = under(&m.sys, &[("t".into(), me), ("gone".into(), u32::MAX - 1)]);
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].procs[0].pid, me);
        assert!(groups[0].procs[0].mem > 0);
        let _ = gpu_rows(); // must not panic on machines without a GPU
        assert!(!disk_rows(&m.disks).iter().any(|d| d.total == 0));
    }
}

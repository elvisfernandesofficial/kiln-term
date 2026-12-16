import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Workspace } from "./state";
import { paneOfPty } from "./registry";
import {
  PAGE, REFRESH_MS, busySummary, depths, gpuDetail, orderGroups, formatBytes, formatPct, paneLabel, percent,
  type KilnGroup, type ProcRow, type Snapshot, type SortKey,
} from "./procs";

interface Props {
  workspaces: Workspace[];
  onClose: () => void;
}

function Meter({ label, value, detail }: { label: string; value: number; detail: string }) {
  const level = value >= 90 ? "hot" : value >= 70 ? "warm" : "";
  return (
    <div className="proc-meter">
      <div className="proc-meter-top">
        <span>{label}</span>
        <span className="proc-meter-detail">{detail}</span>
      </div>
      <div className="proc-bar" role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`proc-bar-fill ${level}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

/** Live view of what Kiln started and what else is running. Polls only while open. */
export function ProcessesPanel({ workspaces, onClose }: Props) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("cpu");
  const [limit, setLimit] = useState(PAGE);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [stopError, setStopError] = useState<string | null>(null);
  const args = useRef({ query, sort, limit });
  args.current = { query, sort, limit };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    try {
      const s = await invoke<Snapshot>("procs_snapshot", { ...args.current });
      if (!alive.current) return;
      setSnap(s);
      setError(null);
    } catch (e) {
      if (alive.current) setError(String(e));
    }
    // Wait for each reading to finish before scheduling the next, so slow machines never pile up requests.
    if (alive.current) timer.current = setTimeout(() => void load(), REFRESH_MS);
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(), 120);
    return () => clearTimeout(t);
  }, [query, sort, limit, load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (confirm !== null) setConfirm(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, confirm]);

  const stop = async (pid: number) => {
    setConfirm(null);
    setStopError(null);
    try {
      await invoke("procs_stop", { pid });
      void load();
    } catch (e) {
      setStopError(String(e));
    }
  };

  const sortBtn = (key: SortKey, label: string, cls = "") => (
    <button className={`proc-th ${cls}${sort === key ? " on" : ""}`} onClick={() => { setSort(key); setLimit(PAGE); }}>
      {label}{sort === key ? (key === "name" || key === "pid" ? " ▲" : " ▼") : ""}
    </button>
  );

  const row = (p: ProcRow, opts: { indent?: number; stoppable?: boolean; isShell?: boolean }) => (
    <div key={p.pid} className="proc-row" style={{ paddingLeft: 8 + (opts.indent ?? 0) * 16 }}>
      <span className="proc-name" title={p.name}>{opts.isShell ? "▸ " : ""}{p.name}</span>
      <span className="proc-num">{p.pid}</span>
      <span className="proc-num">{formatPct(p.cpu)}</span>
      <span className="proc-num">{formatBytes(p.mem)}</span>
      <span className="proc-act">
        {opts.stoppable && confirm !== p.pid && (
          <button className="proc-stop" onClick={() => { setStopError(null); setConfirm(p.pid); }}>Stop</button>
        )}
        {opts.stoppable && confirm === p.pid && (
          <span className="proc-confirm">
            {opts.isShell ? "Close this terminal's shell?" : `Stop ${p.name}?`}
            <button className="proc-stop danger" onClick={() => void stop(p.pid)}>Yes, stop</button>
            <button className="proc-stop" onClick={() => setConfirm(null)}>Cancel</button>
          </span>
        )}
      </span>
    </div>
  );

  const group = (g: KilnGroup) => {
    const pane = paneOfPty(g.ptyId);
    const label = pane ? paneLabel(workspaces, pane) : null;
    const d = depths(g.procs);
    return (
      <div key={g.ptyId} className="proc-group">
        <div className="proc-group-head">
          <span>
            {label ? (
              <>
                <strong>{label.workspace}</strong> › {label.tab}{label.pane ? ` › ${label.pane}` : ""}
              </>
            ) : (
              <strong>Terminal</strong>
            )}
          </span>
          <span className="proc-group-note">{g.busy ? `running: ${busySummary(g)}` : "idle"}</span>
        </div>
        {g.procs.map((p, i) => row(p, { indent: d.get(p.pid) ?? 0, stoppable: true, isShell: i === 0 }))}
      </div>
    );
  };

  const ram = snap ? percent(snap.memUsed, snap.memTotal) : 0;
  const kilnCount = snap ? snap.kiln.reduce((n, g) => n + g.procs.length, 0) : 0;
  const hasMore = snap ? snap.others.length < snap.othersMatched : false;

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal procs-panel" role="dialog" aria-label="Running processes" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Running processes</h2>
          <button aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          {error && <div className="proc-error">Could not read processes: {error}</div>}
          {!snap && !error && <div className="palette-empty">Reading processes…</div>}
          {snap && (
            <>
              <div className="proc-summary">
                <Meter label="CPU" value={snap.cpu} detail={`${formatPct(snap.cpu)} of ${snap.cpuCount} ${snap.cpuCount === 1 ? "core" : "cores"}`} />
                <Meter label="Memory" value={ram} detail={`${formatBytes(snap.memUsed)} of ${formatBytes(snap.memTotal)}`} />
                {snap.gpus.map((g, i) => (
                  <Meter
                    key={`gpu${i}`}
                    label={`GPU ${g.name}`}
                    value={g.usage ?? (g.memUsed != null && g.memTotal != null ? percent(g.memUsed, g.memTotal) : 0)}
                    detail={gpuDetail(g)}
                  />
                ))}
                {snap.disks.map((d) => (
                  <Meter
                    key={`${d.mount}${d.name}`}
                    label={`Disk ${d.mount}`}
                    value={percent(d.total - d.free, d.total)}
                    detail={`${formatBytes(d.total - d.free)} used · ${formatBytes(d.free)} free of ${formatBytes(d.total)}`}
                  />
                ))}
              </div>

              <div className="proc-section">
                <h3>Started by Kiln <span className="proc-count">{kilnCount} {kilnCount === 1 ? "process" : "processes"} in {snap.kiln.length} {snap.kiln.length === 1 ? "terminal" : "terminals"}</span></h3>
                <div className="proc-cols"><span>Name</span><span className="proc-num">PID</span><span className="proc-num">CPU</span><span className="proc-num">Memory</span><span /></div>
                {snap.kiln.length === 0 && <div className="palette-empty">No terminals are running.</div>}
                {orderGroups(workspaces, snap.kiln, paneOfPty).map(group)}
                {stopError && <div className="proc-error">{stopError}</div>}
              </div>

              <div className="proc-section">
                <h3>Other processes <span className="proc-count">{snap.othersMatched === snap.othersTotal ? `${snap.othersTotal} on this computer` : `${snap.othersMatched} of ${snap.othersTotal} match`}</span></h3>
                <input
                  className="proc-search"
                  placeholder="Search by name or PID"
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }}
                />
                <div className="proc-cols">
                  {sortBtn("name", "Name", "left")}
                  {sortBtn("pid", "PID")}
                  {sortBtn("cpu", "CPU")}
                  {sortBtn("mem", "Memory")}
                  <span />
                </div>
                {snap.others.length === 0 && <div className="palette-empty">Nothing matches.</div>}
                {snap.others.map((p) => row(p, {}))}
                {hasMore && <button className="btn proc-more" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, snap.othersMatched - snap.others.length)} more</button>}
              </div>
            </>
          )}
        </div>
        <div className="help-foot">Updates every 2 seconds while this window is open. Read on your computer only; nothing is sent anywhere. Kiln can stop its own processes, never other programs.</div>
      </div>
    </div>
  );
}

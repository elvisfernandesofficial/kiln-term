import { leaves } from "./panes";
import type { Workspace } from "./state";

/** Mirrors the Rust `ProcRow` / `KilnGroup` / `Snapshot` (src-tauri/src/procs.rs). */
export interface ProcRow {
  pid: number;
  parent: number | null;
  name: string;
  /** Share of the whole machine, 0 to 100. */
  cpu: number;
  mem: number;
}
export interface KilnGroup {
  ptyId: string;
  pid: number;
  procs: ProcRow[];
  busy: boolean;
}
export interface DiskRow {
  name: string;
  mount: string;
  total: number;
  free: number;
}
export interface GpuRow {
  name: string;
  usage: number | null;
  memUsed: number | null;
  memTotal: number | null;
}
export interface Snapshot {
  cpu: number;
  cpuCount: number;
  memUsed: number;
  memTotal: number;
  swapUsed: number;
  swapTotal: number;
  disks: DiskRow[];
  gpus: GpuRow[];
  kiln: KilnGroup[];
  others: ProcRow[];
  othersMatched: number;
  othersTotal: number;
}

export type SortKey = "cpu" | "mem" | "name" | "pid";
export const REFRESH_MS = 2000;
export const PAGE = 25;

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "–";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${i === 0 || v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export const formatPct = (n: number): string => `${n >= 10 ? Math.round(n) : n.toFixed(1)}%`;

export const percent = (used: number, total: number): number => (total > 0 ? Math.min(100, Math.max(0, (used / total) * 100)) : 0);

/** Text under a GPU bar, built from whatever the driver reports. */
export function gpuDetail(g: GpuRow): string {
  const parts: string[] = [];
  if (g.usage != null) parts.push(`${formatPct(g.usage)} busy`);
  if (g.memUsed != null && g.memTotal != null) parts.push(`${formatBytes(g.memUsed)} of ${formatBytes(g.memTotal)} video memory`);
  return parts.join(" · ") || "no live numbers from the driver";
}

/** "Workspace › Tab › Pane 2" for a pane id, or null when the pane no longer exists. */
export function paneLabel(workspaces: Workspace[], paneId: string): { workspace: string; tab: string; pane: string | null } | null {
  for (const w of workspaces) {
    for (const t of w.tabs) {
      const ls = leaves(t.root);
      const i = ls.findIndex((l) => l.id === paneId);
      if (i >= 0) return { workspace: w.name, tab: t.title, pane: ls.length > 1 ? `Pane ${i + 1}` : null };
    }
  }
  return null;
}

/** Nesting depth of each process below the group's shell, for indenting the list. */
export function depths(procs: ProcRow[]): Map<number, number> {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const out = new Map<number, number>();
  for (const p of procs) {
    let d = 0;
    let cur: ProcRow | undefined = p;
    while (cur && cur.parent != null && byPid.has(cur.parent) && d < 32) {
      cur = byPid.get(cur.parent);
      d++;
    }
    out.set(p.pid, d);
  }
  return out;
}

/** A short plain-words warning line for a group, e.g. "node, vite". Skips the shell itself. */
export function busySummary(g: KilnGroup): string {
  return g.procs
    .slice(1)
    .map((p) => p.name)
    .filter((n) => !/^(conhost|openconsole)(\.exe)?$/i.test(n))
    .slice(0, 4)
    .join(", ");
}

/** Terminals in the order they appear in the app (workspace, tab, pane); unknown ones last. */
export function orderGroups(workspaces: Workspace[], groups: KilnGroup[], paneOfPty: (ptyId: string) => string | undefined): KilnGroup[] {
  const order = new Map<string, number>();
  for (const w of workspaces) for (const t of w.tabs) for (const l of leaves(t.root)) order.set(l.id, order.size);
  const rank = (g: KilnGroup) => order.get(paneOfPty(g.ptyId) ?? "") ?? Number.MAX_SAFE_INTEGER;
  return [...groups].sort((a, b) => rank(a) - rank(b));
}

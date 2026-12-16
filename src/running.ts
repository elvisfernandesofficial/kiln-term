import { invoke } from "@tauri-apps/api/core";
import { leaves } from "./panes";
import { describe as describeTarget } from "./ssh";
import type { Workspace } from "./state";

export interface RunningProc {
  pid: number;
  name: string;
  cmd: string;
}

/** What one terminal is still doing. */
export interface BusyPane {
  paneId: string;
  tab: string;
  /** "npm run dev", "SSH session to host" ... one short line per program. */
  lines: string[];
}

/** Shortest readable text for a program: its command line if known, else its name. */
export function procLabel(p: { name: string; cmd: string }, max = 70): string {
  const text = (p.cmd.trim() || p.name).replace(/\s+/g, " ");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const MAX_LINES = 3;

/**
 * Work out which terminals of a workspace have something running.
 * `ptyIds` maps pane id to the shell's id (only for panes whose shell is alive);
 * `procs` maps shell id to the programs it has started.
 */
export function busyPanes(ws: Workspace, ptyIds: ReadonlyMap<string, string>, procs: ReadonlyMap<string, RunningProc[]>): BusyPane[] {
  const out: BusyPane[] = [];
  for (const t of ws.tabs) {
    for (const l of leaves(t.root)) {
      const pty = ptyIds.get(l.id);
      if (!pty) continue;
      const list = procs.get(pty) ?? [];
      const lines = list.slice(0, MAX_LINES).map((p) => procLabel(p));
      if (list.length > MAX_LINES) lines.push(`and ${list.length - MAX_LINES} more`);
      if (l.ssh) lines.unshift(`SSH session to ${describeTarget(l.ssh)}`);
      if (lines.length) out.push({ paneId: l.id, tab: t.title, lines });
    }
  }
  return out;
}

/** Ask the shell host which programs are running in a workspace's terminals. Never throws: on error nothing is reported. */
export async function findBusy(ws: Workspace, ptyIdOf: (paneId: string) => string | null): Promise<BusyPane[]> {
  const ptyIds = new Map<string, string>();
  for (const t of ws.tabs) for (const l of leaves(t.root)) {
    const id = ptyIdOf(l.id);
    if (id) ptyIds.set(l.id, id);
  }
  if (ptyIds.size === 0) return [];
  const procs = new Map<string, RunningProc[]>();
  try {
    const res = await invoke<{ id: string; procs: RunningProc[] }[]>("pty_running", { ids: [...ptyIds.values()] });
    for (const r of res) procs.set(r.id, r.procs);
  } catch {
    // Without process info, SSH panes are still reported below.
  }
  return busyPanes(ws, ptyIds, procs);
}

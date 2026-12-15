import { invoke } from "@tauri-apps/api/core";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { debugLog } from "./log";

/** How soon after launch the first automatic check runs, and how often it repeats. */
export const FIRST_CHECK_DELAY_MS = 10_000;
export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

const parse = (v: string): { nums: number[]; pre: string[] } | null => {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(v.trim());
  if (!m) return null;
  return { nums: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split(".") : [] };
};

/** Semver comparison: -1 if a < b, 0 if equal, 1 if a > b; null if either is not a valid version. */
export function compareVersions(a: string, b: string): -1 | 0 | 1 | null {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x.nums[i] !== y.nums[i]) return x.nums[i] < y.nums[i] ? -1 : 1;
  // A release is newer than any prerelease of the same version.
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) return Number(p) < Number(q) ? -1 : 1;
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

export const isNewerVersion = (current: string, candidate: string): boolean => compareVersions(current, candidate) === -1;

/** Whether to show the "update available" banner for `found`. `dismissed` is the version the user chose "Later" for. */
export function shouldAnnounce(current: string, found: string, dismissed: string | null): boolean {
  return isNewerVersion(current, found) && found !== dismissed;
}

/** Whole-number download percentage, or null while the total size is unknown. */
export function percent(done: number, total: number | null | undefined): number | null {
  if (!total || total <= 0) return null;
  return Math.max(0, Math.min(100, Math.floor((done / total) * 100)));
}

export type UpdateStatus =
  | { kind: "available"; version: string; notes: string }
  | { kind: "downloading"; version: string; percent: number | null }
  | { kind: "ready"; version: string }
  | { kind: "error"; version: string };

let pending: Update | null = null;

/** False in dev builds and until a real updater public key is in tauri.conf.json. */
export async function updatesEnabled(): Promise<boolean> {
  if (import.meta.env.DEV) return false;
  try {
    return await invoke<boolean>("updates_enabled");
  } catch {
    return false;
  }
}

export type CheckResult = { kind: "update"; version: string; notes: string } | { kind: "none" } | { kind: "failed" };

/** Ask the update server. Never throws: an unreachable server or a 404 is just logged. */
export async function checkForUpdate(currentVersion: string): Promise<CheckResult> {
  try {
    const update = await check();
    if (!update || !isNewerVersion(currentVersion, update.version)) return { kind: "none" };
    pending = update;
    return { kind: "update", version: update.version, notes: update.body ?? "" };
  } catch (e) {
    debugLog(`update check failed: ${String(e)}`);
    return { kind: "failed" };
  }
}

/** Download without installing, so running terminals are untouched until the user restarts. */
export async function downloadUpdate(onProgress: (percentDone: number | null) => void): Promise<boolean> {
  if (!pending) return false;
  let done = 0;
  let total: number | null = null;
  try {
    await pending.download((e: DownloadEvent) => {
      if (e.event === "Started") total = e.data.contentLength ?? null;
      else if (e.event === "Progress") {
        done += e.data.chunkLength;
        onProgress(percent(done, total));
      }
    });
    return true;
  } catch (e) {
    debugLog(`update download failed: ${String(e)}`);
    return false;
  }
}

/** Install the downloaded update and restart. Only call after the user confirmed. */
export async function installAndRestart(): Promise<boolean> {
  if (!pending) return false;
  try {
    await pending.install();
    await relaunch();
    return true;
  } catch (e) {
    debugLog(`update install failed: ${String(e)}`);
    return false;
  }
}

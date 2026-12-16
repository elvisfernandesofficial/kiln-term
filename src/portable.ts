/**
 * Portable workspace files: export workspaces to JSON and import them again.
 *
 * Importing only ever reads and validates data. Nothing in a file is run;
 * startup commands are kept as text and stay blocked until the user allows them.
 */
import { isColorId } from "./colors";
import { cleanCwd } from "./cwd";
import { leaves, type Leaf, type PaneNode } from "./panes";
import { exportApi, remapApi, sanitizeApi, type ApiPane } from "./api";
import { sanitizeIcon } from "./icons";
import { cleanStartup } from "./startup";
import { sanitizeArt, sanitizePaneArt } from "./art";
import { newTab, uid, type Tab, type Workspace } from "./state";

export const FORMAT = "kiln-workspaces";
export const FORMAT_VERSION = 1;

export const LIMITS = {
  fileChars: 2_000_000,
  workspaces: 100,
  tabs: 100,
  panes: 64,
  depth: 16,
  name: 200,
  shell: 512,
};

export type PortableNode =
  | { kind: "leaf"; cwd?: string; shell?: string; startup?: string; art?: string; api?: ApiPane; focus?: boolean }
  | { kind: "split"; dir: "row" | "column"; ratio: number; a: PortableNode; b: PortableNode };

export interface PortableTab {
  title: string;
  color?: string;
  /** Built-in icon id or a single emoji (see icons.tsx). */
  icon?: string;
  root: PortableNode;
}

export interface PortableWorkspace {
  name: string;
  color?: string;
  icon?: string;
  /** Line-art background id (see art.ts). */
  art?: string;
  /** Index into `tabs` of the tab that was selected. */
  activeTab?: number;
  tabs: PortableTab[];
}

export interface PortableFile {
  format: typeof FORMAT;
  version: number;
  exportedAt?: string;
  app?: string;
  workspaces: PortableWorkspace[];
}

// ---------- export ----------

function exportNode(n: PaneNode, focusId: string): PortableNode {
  if (n.kind === "leaf") {
    const out: PortableNode = { kind: "leaf" };
    if (n.api) {
      // API tabs travel without secrets and without saved results.
      out.api = exportApi(n.api);
      if (n.id === focusId) out.focus = true;
      return out;
    }
    if (n.cwd) out.cwd = n.cwd;
    if (n.shell) out.shell = n.shell;
    if (n.startup) out.startup = n.startup;
    if (n.art) out.art = n.art;
    if (n.id === focusId) out.focus = true;
    return out;
  }
  return { kind: "split", dir: n.dir, ratio: n.ratio, a: exportNode(n.a, focusId), b: exportNode(n.b, focusId) };
}

export function exportWorkspaces(workspaces: Workspace[], app?: string, now = new Date()): PortableFile {
  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    exportedAt: now.toISOString(),
    ...(app ? { app } : {}),
    workspaces: workspaces.map((w) => {
      const out: PortableWorkspace = {
        name: w.name,
        tabs: w.tabs.map((t) => {
          const tab: PortableTab = { title: t.title, root: exportNode(t.root, t.focusedPane) };
          if (t.color) tab.color = t.color;
          if (t.icon) tab.icon = t.icon;
          return tab;
        }),
      };
      if (w.color) out.color = w.color;
      if (w.icon) out.icon = w.icon;
      if (w.art) out.art = w.art;
      const at = w.tabs.findIndex((t) => t.id === w.activeTabId);
      if (at > 0) out.activeTab = at;
      return out;
    }),
  };
}

export const stringifyPortable = (f: PortableFile): string => JSON.stringify(f, null, 2) + "\n";

/** A safe default file name such as "kiln-work.json". */
export function exportFileName(workspaces: Workspace[], all: boolean): string {
  if (all || workspaces.length !== 1) return "kiln-workspaces.json";
  const slug = workspaces[0].name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `kiln-${slug || "workspace"}.json`;
}

// ---------- import: validation ----------

export type ParseResult = { ok: true; file: PortableFile } | { ok: false; error: string };

class Invalid extends Error {}
const fail = (msg: string): never => {
  throw new Invalid(msg);
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function cleanText(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim();
  return t ? t.slice(0, max) : undefined;
}

function parseNode(raw: unknown, where: string, count: { n: number }, depth = 0): PortableNode {
  if (!isObj(raw) || depth > LIMITS.depth) return fail(`${where}: the pane layout is invalid.`);
  if (raw.kind === "leaf") {
    if (++count.n > LIMITS.panes) return fail(`${where}: more than ${LIMITS.panes} panes in one tab.`);
    const leaf: PortableNode = { kind: "leaf" };
    const api = sanitizeApi(raw.api);
    if (api) {
      leaf.api = exportApi(api);
      if (raw.focus === true) leaf.focus = true;
      return leaf;
    }
    const cwd = cleanCwd(raw.cwd);
    if (cwd) leaf.cwd = cwd;
    const shell = cleanText(raw.shell, LIMITS.shell);
    if (shell) leaf.shell = shell;
    const startup = cleanStartup(raw.startup);
    if (startup) leaf.startup = startup;
    const paneArt = sanitizePaneArt(raw.art);
    if (paneArt) leaf.art = paneArt;
    if (raw.focus === true) leaf.focus = true;
    return leaf;
  }
  if (raw.kind === "split" && (raw.dir === "row" || raw.dir === "column")) {
    const ratio = typeof raw.ratio === "number" && Number.isFinite(raw.ratio) ? Math.min(0.9, Math.max(0.1, raw.ratio)) : 0.5;
    return { kind: "split", dir: raw.dir, ratio, a: parseNode(raw.a, where, count, depth + 1), b: parseNode(raw.b, where, count, depth + 1) };
  }
  return fail(`${where}: the pane layout is invalid.`);
}

/** Parse and validate a workspace file's text. Never throws and never runs anything. */
export function parsePortable(text: string): ParseResult {
  try {
    if (text.length > LIMITS.fileChars) return fail("The file is too large to be a workspace file.");
    let raw: unknown;
    try {
      raw = JSON.parse(text.replace(/^﻿/, ""));
    } catch {
      return fail("This is not a valid JSON file.");
    }
    if (!isObj(raw) || raw.format !== FORMAT) return fail("This is not a Kiln workspace file.");
    if (typeof raw.version !== "number" || !Number.isInteger(raw.version) || raw.version < 1) {
      return fail("The file has no valid version number.");
    }
    if (raw.version > FORMAT_VERSION) {
      return fail(`This file was made by a newer version of Kiln (file format ${raw.version}). Update Kiln, then try again.`);
    }
    if (!Array.isArray(raw.workspaces) || raw.workspaces.length === 0) return fail("The file contains no workspaces.");
    if (raw.workspaces.length > LIMITS.workspaces) return fail(`The file has more than ${LIMITS.workspaces} workspaces.`);
    const workspaces = raw.workspaces.map((w, wi): PortableWorkspace => {
      const at = `Workspace ${wi + 1}`;
      if (!isObj(w)) return fail(`${at} is invalid.`);
      const name = cleanText(w.name, LIMITS.name);
      if (!name) return fail(`${at} has no name.`);
      if (!Array.isArray(w.tabs) || w.tabs.length === 0) return fail(`"${name}" has no tabs.`);
      if (w.tabs.length > LIMITS.tabs) return fail(`"${name}" has more than ${LIMITS.tabs} tabs.`);
      const tabs = w.tabs.map((t, ti): PortableTab => {
        const where = `"${name}", tab ${ti + 1}`;
        if (!isObj(t)) return fail(`${where} is invalid.`);
        const tab: PortableTab = {
          title: cleanText(t.title, LIMITS.name) ?? `Terminal ${ti + 1}`,
          root: parseNode(t.root, where, { n: 0 }),
        };
        if (isColorId(t.color)) tab.color = t.color;
        const tabIcon = sanitizeIcon(t.icon);
        if (tabIcon) tab.icon = tabIcon;
        return tab;
      });
      const out: PortableWorkspace = { name, tabs };
      if (isColorId(w.color)) out.color = w.color;
      const icon = sanitizeIcon(w.icon);
      if (icon) out.icon = icon;
      const art = sanitizeArt(w.art);
      if (art) out.art = art;
      if (typeof w.activeTab === "number" && Number.isInteger(w.activeTab) && w.activeTab > 0 && w.activeTab < tabs.length) {
        out.activeTab = w.activeTab;
      }
      return out;
    });
    const file: PortableFile = { format: FORMAT, version: raw.version, workspaces };
    const when = cleanText(raw.exportedAt, 40);
    if (when) file.exportedAt = when;
    const app = cleanText(raw.app, 40);
    if (app) file.app = app;
    return { ok: true, file };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    return { ok: false, error: "This file could not be read." };
  }
}

// ---------- import: preview ----------

const nodeLeaves = (n: PortableNode): Extract<PortableNode, { kind: "leaf" }>[] =>
  n.kind === "leaf" ? [n] : [...nodeLeaves(n.a), ...nodeLeaves(n.b)];

export interface StartupEntry {
  tab: string;
  pane: number;
  command: string;
}

export interface WorkspaceSummary {
  name: string;
  tabs: number;
  panes: number;
  startup: StartupEntry[];
  /** Shell ids this workspace asks for. */
  shells: string[];
}

export function summarize(file: PortableFile): WorkspaceSummary[] {
  return file.workspaces.map((w) => {
    const startup: StartupEntry[] = [];
    const shells = new Set<string>();
    let panes = 0;
    for (const t of w.tabs) {
      nodeLeaves(t.root).forEach((l, i) => {
        panes++;
        if (l.shell) shells.add(l.shell);
        if (l.startup) startup.push({ tab: t.title, pane: i + 1, command: l.startup });
      });
    }
    return { name: w.name, tabs: w.tabs.length, panes, startup, shells: [...shells] };
  });
}

/** Shell ids the file asks for that this machine does not have. Empty when detection found nothing. */
export function missingShells(file: PortableFile, available: string[]): string[] {
  if (available.length === 0) return [];
  const have = new Set(available);
  const out = new Set<string>();
  for (const s of summarize(file)) for (const id of s.shells) if (!have.has(id)) out.add(id);
  return [...out];
}

// ---------- import: building workspaces ----------

function buildNode(n: PortableNode, shells: Set<string> | null): { node: PaneNode; focus?: string } {
  if (n.kind === "leaf") {
    const leaf: Leaf = { kind: "leaf", id: uid() };
    if (n.api) {
      leaf.api = remapApi(n.api, false);
      return { node: leaf, focus: n.focus ? leaf.id : undefined };
    }
    if (n.cwd) leaf.cwd = n.cwd;
    // A shell this machine does not have falls back to the default shell.
    if (n.shell && (!shells || shells.has(n.shell))) leaf.shell = n.shell;
    if (n.startup) leaf.startup = n.startup;
    if (n.art) leaf.art = n.art;
    return { node: leaf, focus: n.focus ? leaf.id : undefined };
  }
  const a = buildNode(n.a, shells);
  const b = buildNode(n.b, shells);
  return { node: { kind: "split", id: uid(), dir: n.dir, ratio: n.ratio, a: a.node, b: b.node }, focus: a.focus ?? b.focus };
}

export interface BuildOptions {
  /** Shell ids available here; null or empty keeps every shell id as written. */
  shells?: string[] | null;
  /** The user allowed this file's startup commands to run. */
  allowStartup: boolean;
}

/** Turn a validated file into workspaces with fresh ids. Pure: starts nothing. */
export function buildWorkspaces(file: PortableFile, opts: BuildOptions): Workspace[] {
  const shells = opts.shells && opts.shells.length ? new Set(opts.shells) : null;
  return file.workspaces.map((pw) => {
    const tabs: Tab[] = pw.tabs.map((pt) => {
      const { node, focus } = buildNode(pt.root, shells);
      const first = leaves(node)[0];
      const focusedPane = focus ?? first.id;
      const base = newTab(pt.title);
      return {
        ...base,
        title: pt.title,
        root: node,
        focusedPane,
        cwd: leaves(node).find((l) => l.id === focusedPane)?.cwd,
        color: pt.color,
        icon: pt.icon,
      };
    });
    const hasStartup = tabs.some((t) => leaves(t.root).some((l) => l.startup));
    const ws: Workspace = {
      id: uid(),
      name: pw.name,
      tabs,
      activeTabId: tabs[pw.activeTab ?? 0]?.id ?? tabs[0].id,
      createdAt: Date.now(),
      color: pw.color,
      icon: pw.icon,
      art: pw.art,
    };
    if (hasStartup && !opts.allowStartup) ws.startupUntrusted = true;
    return ws;
  });
}

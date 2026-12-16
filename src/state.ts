import { isColorId } from "./colors";
import { sanitizeIcon } from "./icons";
import { sanitizeArt, sanitizePaneArt } from "./art";
import { acceptCwd, cleanCwd } from "./cwd";
import {
  cloneTree, findLeaf, leaves, mapLeaf, neighbor, removeLeaf, sanitizeNode, setRatio, splitLeaf,
  type FocusDir, type Leaf, type PaneNode, type SplitDir,
} from "./panes";
import { cleanStartup } from "./startup";
import { newApiPane, sanitizeApi, type ApiPane } from "./api";
import type { SshTarget } from "./ssh";
import { defaultSettings, sanitizeSettings, type Settings } from "./settings";
import { sanitizeSnippets, type Snippet } from "./snippets";

export interface Tab {
  id: string;
  title: string;
  /** Working directory of the focused pane; new tabs and duplicates start here. */
  cwd?: string;
  /** Split-pane layout. Each leaf is one terminal with its own shell and directory. */
  root: PaneNode;
  /** Id of the focused leaf in `root`. */
  focusedPane: string;
  /** Accent colour id from colors.ts. */
  color?: string;
  /** Built-in icon id or a single emoji (see icons.tsx). */
  icon?: string;
}

export interface Workspace {
  id: string;
  name: string;
  tabs: Tab[];
  activeTabId: string;
  createdAt: number;
  color?: string;
  /**
   * Set on imported workspaces whose startup commands the user has not allowed.
   * While set, no startup command in this workspace runs.
   */
  startupUntrusted?: boolean;
  icon?: string;
  /** Line-art background id (art.ts): shown on the workspace button and behind its terminals. */
  art?: string;
}

export interface AppState {
  version: 1;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  settings: Settings;
  /** Saved command snippets (see snippets.ts). Missing in older saves. */
  snippets?: Snippet[];
  /**
   * Workspaces that were closed but kept: no terminals run for them, and they are
   * not in the sidebar's main list. Missing in older saves (meaning none).
   */
  closed?: Workspace[];
}

export type Action =
  | { type: "workspace/create"; name?: string }
  | { type: "workspace/rename"; id: string; name: string }
  | { type: "workspace/duplicate"; id: string }
  | { type: "workspace/delete"; id: string }
  /** Stop a workspace's terminals and move it to the saved list. */
  | { type: "workspace/close"; id: string }
  /** Bring a saved workspace back; its terminals start fresh in their last folders. */
  | { type: "workspace/open"; id: string }
  /** Forget a saved (closed) workspace for good. */
  | { type: "workspace/deleteSaved"; id: string }
  | { type: "workspace/switch"; id: string }
  | { type: "workspace/color"; id: string; color?: string }
  | { type: "workspace/icon"; id: string; icon?: string }
  | { type: "workspace/art"; id: string; art?: string }
  | { type: "pane/art"; id: string; art?: string }
  | { type: "workspace/reorder"; from: number; to: number }
  | { type: "workspace/add"; workspaces: Workspace[]; onClash: "rename" | "replace" }
  | { type: "workspace/trust"; id: string; trusted: boolean }
  | { type: "workspace/clearStartup"; id: string }
  | { type: "pane/startup"; id: string; startup?: string }
  | { type: "tab/add"; cwd?: string; shell?: string; ssh?: SshTarget; title?: string }
  /** Open a new API client tab. */
  | { type: "tab/addApi" }
  /** Replace the API pane's saved data (endpoints, environments, results). */
  | { type: "pane/api"; id: string; api: ApiPane }
  | { type: "tab/close"; id: string }
  | { type: "tab/select"; id: string }
  | { type: "tab/rename"; id: string; title: string }
  | { type: "tab/duplicate"; id: string }
  | { type: "tab/closeOthers"; id: string }
  | { type: "tab/color"; id: string; color?: string }
  | { type: "tab/icon"; id: string; icon?: string }
  | { type: "tab/reorder"; from: number; to: number }
  /** Move a tab one step (or more) left (negative) or right (positive). */
  | { type: "tab/move"; id: string; delta: number }
  | { type: "pane/split"; dir: SplitDir; shell?: string; ssh?: SshTarget; id?: string }
  | { type: "pane/close"; id?: string }
  | { type: "pane/focus"; id: string }
  | { type: "pane/focusDir"; dir: FocusDir }
  | { type: "pane/resize"; splitId: string; ratio: number }
  | { type: "pane/cwd"; id: string; cwd: string }
  | { type: "settings/update"; patch: Partial<Settings> }
  | { type: "snippets/set"; snippets: Snippet[] };

export const uid = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export function newTab(title = "Terminal", cwd?: string, shell?: string, ssh?: SshTarget): Tab {
  const leaf: Leaf = { kind: "leaf", id: uid(), cwd, shell, ssh };
  return { id: uid(), title, cwd, root: leaf, focusedPane: leaf.id };
}

export function newApiTab(title = "API"): Tab {
  const leaf: Leaf = { kind: "leaf", id: uid(), api: newApiPane() };
  return { id: uid(), title, root: leaf, focusedPane: leaf.id, icon: "api" };
}

function cloneTab(t: Tab): Tab {
  const { root, idMap } = cloneTree(t.root, uid);
  return { ...t, id: uid(), root, focusedPane: idMap.get(t.focusedPane) ?? leaves(root)[0].id };
}

/** Make `paneId` the focused pane of its tab and keep the tab's cwd in step. */
function withFocus(t: Tab, paneId: string): Tab {
  const leaf = findLeaf(t.root, paneId);
  if (!leaf) return t;
  return { ...t, focusedPane: paneId, cwd: leaf.cwd ?? t.cwd };
}

export function newWorkspace(name: string): Workspace {
  const tab = newTab();
  return { id: uid(), name, tabs: [tab], activeTabId: tab.id, createdAt: Date.now() };
}

export function initialState(): AppState {
  const ws = newWorkspace("Default");
  return { version: 1, workspaces: [ws], activeWorkspaceId: ws.id, settings: defaultSettings() };
}

function sanitizeWorkspaces(list: unknown[]): Workspace[] {
  const workspaces: Workspace[] = [];
  for (const w of list as Workspace[]) {
    if (!w || typeof w.id !== "string" || typeof w.name !== "string") continue;
    const tabs = (Array.isArray(w.tabs) ? w.tabs : [])
      .filter((t) => t && typeof t.id === "string")
      .map((t): Tab => {
        const cwd = cleanCwd(t.cwd) ?? undefined;
        // Older saves have no pane tree: they become a single pane in the tab's directory.
        const root = sanitizeNode(t.root) ?? { kind: "leaf" as const, id: uid(), cwd };
        const first = leaves(root)[0];
        const focusedPane = findLeaf(root, t.focusedPane)?.id ?? first.id;
        return {
          id: t.id,
          title: typeof t.title === "string" ? t.title : "Terminal",
          cwd: findLeaf(root, focusedPane)?.cwd ?? cwd,
          color: isColorId(t.color) ? t.color : undefined,
          icon: sanitizeIcon(t.icon),
          root,
          focusedPane,
        };
      });
    if (tabs.length === 0) tabs.push(newTab());
    const activeTabId = tabs.some((t) => t.id === w.activeTabId) ? w.activeTabId : tabs[0].id;
    workspaces.push({
      id: w.id,
      name: w.name,
      tabs,
      activeTabId,
      createdAt: typeof w.createdAt === "number" ? w.createdAt : Date.now(),
      color: isColorId(w.color) ? w.color : undefined,
      startupUntrusted: w.startupUntrusted === true ? true : undefined,
      icon: sanitizeIcon(w.icon),
      art: sanitizeArt(w.art),
    });
  }
  return workspaces;
}

/** Validate and repair state read from disk; returns null if unusable. */
export function sanitize(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<AppState>;
  if (!Array.isArray(r.workspaces)) return null;
  const workspaces = sanitizeWorkspaces(r.workspaces);
  if (workspaces.length === 0) return null;
  const activeWorkspaceId = workspaces.some((w) => w.id === r.activeWorkspaceId)
    ? (r.activeWorkspaceId as string)
    : workspaces[0].id;
  // Saved workspaces: same repair rules; ids must not clash with open ones.
  const taken = new Set(workspaces.map((w) => w.id));
  const closed = sanitizeWorkspaces(Array.isArray(r.closed) ? r.closed : []).filter((w) => !taken.has(w.id) && taken.add(w.id));
  return { version: 1, workspaces, activeWorkspaceId, settings: sanitizeSettings(r.settings), snippets: sanitizeSnippets(r.snippets), ...(closed.length ? { closed } : {}) };
}

function clearStartup(n: PaneNode): PaneNode {
  if (n.kind === "leaf") return n.startup ? { ...n, startup: undefined } : n;
  return { ...n, a: clearStartup(n.a), b: clearStartup(n.b) };
}

function move<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function uniqueName(base: string, existing: Workspace[]): string {
  const names = new Set(existing.map((w) => w.name));
  if (!names.has(base)) return base;
  for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
}

function updateActive(state: AppState, fn: (w: Workspace) => Workspace): AppState {
  return {
    ...state,
    workspaces: state.workspaces.map((w) => (w.id === state.activeWorkspaceId ? fn(w) : w)),
  };
}

function mapTabs(state: AppState, fn: (t: Tab) => Tab): AppState {
  let changed = false;
  const workspaces = state.workspaces.map((w) => {
    let wc = false;
    const tabs = w.tabs.map((t) => {
      const n = fn(t);
      if (n !== t) wc = true;
      return n;
    });
    if (!wc) return w;
    changed = true;
    return { ...w, tabs };
  });
  return changed ? { ...state, workspaces } : state;
}

function updateActiveTab(state: AppState, fn: (t: Tab) => Tab): AppState {
  return updateActive(state, (w) => {
    const tabs = w.tabs.map((t) => (t.id === w.activeTabId ? fn(t) : t));
    return tabs.some((t, i) => t !== w.tabs[i]) ? { ...w, tabs } : w;
  });
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "workspace/create": {
      const ws = newWorkspace(uniqueName(action.name?.trim() || "Workspace", state.workspaces));
      return { ...state, workspaces: [...state.workspaces, ws], activeWorkspaceId: ws.id };
    }
    case "workspace/rename": {
      const name = action.name.trim();
      if (!name) return state;
      return {
        ...state,
        workspaces: state.workspaces.map((w) => (w.id === action.id ? { ...w, name } : w)),
      };
    }
    case "workspace/duplicate": {
      const src = state.workspaces.find((w) => w.id === action.id);
      if (!src) return state;
      const idMap = new Map<string, string>();
      const tabs = src.tabs.map((t) => {
        const copy = cloneTab(t);
        idMap.set(t.id, copy.id);
        return copy;
      });
      const copy: Workspace = {
        id: uid(),
        name: uniqueName(`${src.name} copy`, state.workspaces),
        tabs,
        activeTabId: idMap.get(src.activeTabId) ?? tabs[0].id,
        createdAt: Date.now(),
        // A copy of a workspace whose startup commands are blocked stays blocked.
        startupUntrusted: src.startupUntrusted,
        color: src.color,
        icon: src.icon,
        art: src.art,
      };
      const idx = state.workspaces.indexOf(src);
      const workspaces = state.workspaces.slice();
      workspaces.splice(idx + 1, 0, copy);
      return { ...state, workspaces, activeWorkspaceId: copy.id };
    }
    case "workspace/delete": {
      if (state.workspaces.length <= 1) {
        // Never leave the app without a workspace: replace it with a fresh one.
        const ws = newWorkspace("Default");
        return { ...state, workspaces: [ws], activeWorkspaceId: ws.id };
      }
      const idx = state.workspaces.findIndex((w) => w.id === action.id);
      if (idx < 0) return state;
      const workspaces = state.workspaces.filter((w) => w.id !== action.id);
      const activeWorkspaceId =
        state.activeWorkspaceId === action.id
          ? workspaces[Math.min(idx, workspaces.length - 1)].id
          : state.activeWorkspaceId;
      return { ...state, workspaces, activeWorkspaceId };
    }
    case "workspace/close": {
      const ws = state.workspaces.find((w) => w.id === action.id);
      if (!ws) return state;
      let workspaces = state.workspaces.filter((w) => w.id !== action.id);
      let activeWorkspaceId = state.activeWorkspaceId;
      if (workspaces.length === 0) {
        // Never leave the app without an open workspace.
        const fresh = newWorkspace("Default");
        workspaces = [fresh];
        activeWorkspaceId = fresh.id;
      } else if (activeWorkspaceId === action.id) {
        const idx = state.workspaces.findIndex((w) => w.id === action.id);
        activeWorkspaceId = workspaces[Math.min(idx, workspaces.length - 1)].id;
      }
      return { ...state, workspaces, activeWorkspaceId, closed: [ws, ...(state.closed ?? [])] };
    }
    case "workspace/open": {
      const ws = (state.closed ?? []).find((w) => w.id === action.id);
      if (!ws) return state;
      const opened = { ...ws, name: uniqueName(ws.name, state.workspaces) };
      const closed = (state.closed ?? []).filter((w) => w.id !== action.id);
      return { ...state, workspaces: [...state.workspaces, opened], activeWorkspaceId: opened.id, closed: closed.length ? closed : undefined };
    }
    case "workspace/deleteSaved": {
      const closed = (state.closed ?? []).filter((w) => w.id !== action.id);
      return closed.length === (state.closed ?? []).length ? state : { ...state, closed: closed.length ? closed : undefined };
    }
    case "workspace/color": {
      const color = isColorId(action.color) ? action.color : undefined;
      return {
        ...state,
        workspaces: state.workspaces.map((w) => (w.id === action.id ? { ...w, color } : w)),
      };
    }
    case "workspace/add": {
      if (action.workspaces.length === 0) return state;
      let list = state.workspaces.slice();
      const added: Workspace[] = [];
      for (const w of action.workspaces) {
        const clash = list.findIndex((x) => x.name === w.name);
        if (clash >= 0 && action.onClash === "replace") {
          added.push(w);
          list[clash] = w;
          // Any further workspaces with the same name are dropped by name below.
          list = list.filter((x, i) => i === clash || x.name !== w.name);
        } else {
          const named = { ...w, name: uniqueName(w.name, list) };
          added.push(named);
          list.push(named);
        }
      }
      return { ...state, workspaces: list, activeWorkspaceId: added[0].id };
    }
    case "workspace/trust":
      return {
        ...state,
        workspaces: state.workspaces.map((w) =>
          w.id === action.id ? { ...w, startupUntrusted: action.trusted ? undefined : true } : w,
        ),
      };
    case "workspace/clearStartup":
      return {
        ...state,
        workspaces: state.workspaces.map((w) => {
          if (w.id !== action.id) return w;
          const tabs = w.tabs.map((t) => ({ ...t, root: clearStartup(t.root) }));
          return { ...w, tabs, startupUntrusted: undefined };
        }),
      };
    case "pane/startup":
      return mapTabs(state, (t) => {
        const leaf = findLeaf(t.root, action.id);
        if (!leaf) return t;
        const startup = cleanStartup(action.startup);
        if (leaf.startup === startup) return t;
        return { ...t, root: mapLeaf(t.root, action.id, (l) => ({ ...l, startup })) };
      });
    case "workspace/art": {
      const art = sanitizeArt(action.art);
      return {
        ...state,
        workspaces: state.workspaces.map((w) => (w.id === action.id ? { ...w, art } : w)),
      };
    }
    case "pane/art":
      return mapTabs(state, (t) => {
        const leaf = findLeaf(t.root, action.id);
        if (!leaf) return t;
        const art = sanitizePaneArt(action.art);
        if (leaf.art === art) return t;
        return { ...t, root: mapLeaf(t.root, action.id, (l) => ({ ...l, art })) };
      });
    case "workspace/icon": {
      const icon = sanitizeIcon(action.icon);
      return {
        ...state,
        workspaces: state.workspaces.map((w) => (w.id === action.id ? { ...w, icon } : w)),
      };
    }
    case "workspace/switch":
      return state.workspaces.some((w) => w.id === action.id)
        ? { ...state, activeWorkspaceId: action.id }
        : state;
    case "workspace/reorder":
      return { ...state, workspaces: move(state.workspaces, action.from, action.to) };
    case "tab/add":
      return updateActive(state, (w) => {
        // New tabs open where the current tab is, unless told otherwise.
        const here = w.tabs.find((t) => t.id === w.activeTabId)?.cwd;
        // The shell is the one asked for, else the default shell from settings.
        // An SSH tab has no local directory and no local shell.
        const tab = action.ssh
          ? newTab(action.title || action.ssh.host, undefined, undefined, action.ssh)
          : newTab(`Terminal ${w.tabs.length + 1}`, action.cwd ?? here, action.shell ?? state.settings.defaultShell);
        return { ...w, tabs: [...w.tabs, tab], activeTabId: tab.id };
      });
    case "tab/addApi":
      return updateActive(state, (w) => {
        const n = w.tabs.filter((t) => leaves(t.root).some((l) => l.api)).length;
        const tab = newApiTab(n ? `API ${n + 1}` : "API");
        return { ...w, tabs: [...w.tabs, tab], activeTabId: tab.id };
      });
    case "pane/api":
      return mapTabs(state, (t) => {
        const leaf = findLeaf(t.root, action.id);
        const api = leaf?.api ? sanitizeApi(action.api) : undefined;
        return leaf && api ? { ...t, root: mapLeaf(t.root, action.id, (l) => ({ ...l, api })) } : t;
      });
    case "tab/close":
      return updateActive(state, (w) => {
        const idx = w.tabs.findIndex((t) => t.id === action.id);
        if (idx < 0) return w;
        let tabs = w.tabs.filter((t) => t.id !== action.id);
        if (tabs.length === 0) tabs = [newTab()];
        const activeTabId =
          w.activeTabId === action.id ? tabs[Math.min(idx, tabs.length - 1)].id : w.activeTabId;
        return { ...w, tabs, activeTabId };
      });
    case "tab/select":
      return updateActive(state, (w) =>
        w.tabs.some((t) => t.id === action.id) ? { ...w, activeTabId: action.id } : w,
      );
    case "tab/rename":
      return updateActive(state, (w) => {
        const title = action.title.trim();
        if (!title) return w;
        return { ...w, tabs: w.tabs.map((t) => (t.id === action.id ? { ...t, title } : t)) };
      });
    case "tab/duplicate":
      return updateActive(state, (w) => {
        const idx = w.tabs.findIndex((t) => t.id === action.id);
        if (idx < 0) return w;
        const copy = cloneTab(w.tabs[idx]);
        const tabs = w.tabs.slice();
        tabs.splice(idx + 1, 0, copy);
        return { ...w, tabs, activeTabId: copy.id };
      });
    case "tab/closeOthers":
      return updateActive(state, (w) => {
        const keep = w.tabs.find((t) => t.id === action.id);
        return keep ? { ...w, tabs: [keep], activeTabId: keep.id } : w;
      });
    case "tab/color":
      return updateActive(state, (w) => {
        const color = isColorId(action.color) ? action.color : undefined;
        return { ...w, tabs: w.tabs.map((t) => (t.id === action.id ? { ...t, color } : t)) };
      });
    case "tab/icon":
      return updateActive(state, (w) => {
        const icon = sanitizeIcon(action.icon);
        return { ...w, tabs: w.tabs.map((t) => (t.id === action.id ? { ...t, icon } : t)) };
      });
    case "tab/reorder":
      return updateActive(state, (w) => ({ ...w, tabs: move(w.tabs, action.from, action.to) }));
    case "tab/move":
      return updateActive(state, (w) => {
        const from = w.tabs.findIndex((t) => t.id === action.id);
        if (from < 0) return w;
        const to = Math.max(0, Math.min(w.tabs.length - 1, from + action.delta));
        return to === from ? w : { ...w, tabs: move(w.tabs, from, to) };
      });
    case "snippets/set":
      return { ...state, snippets: sanitizeSnippets(action.snippets) };
    case "settings/update":
      return { ...state, settings: sanitizeSettings({ ...state.settings, ...action.patch }) };
    case "pane/split":
      return updateActiveTab(state, (t) => {
        const src = findLeaf(t.root, action.id ?? t.focusedPane);
        if (!src) return t;
        // A new pane runs the shell asked for, else the same shell as the pane it splits.
        // A pane split from an SSH pane is a local shell unless an SSH target is asked for.
        const fresh: Leaf = action.ssh
          ? { kind: "leaf", id: uid(), ssh: action.ssh }
          : { kind: "leaf", id: uid(), cwd: src.ssh ? t.cwd : src.cwd ?? t.cwd, shell: action.shell ?? src.shell };
        return withFocus({ ...t, root: splitLeaf(t.root, src.id, action.dir, fresh, uid()) }, fresh.id);
      });
    case "pane/close": {
      const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId)!;
      const tab = ws.tabs.find((t) => t.id === ws.activeTabId);
      if (!tab) return state;
      const id = action.id ?? tab.focusedPane;
      if (!findLeaf(tab.root, id)) return state;
      if (leaves(tab.root).length <= 1) return reducer(state, { type: "tab/close", id: tab.id });
      return updateActiveTab(state, (t) => {
        const order = leaves(t.root).map((l) => l.id);
        const root = removeLeaf(t.root, id);
        if (!root) return t;
        if (t.focusedPane !== id) return { ...t, root };
        const at = order.indexOf(id);
        const remaining = leaves(root).map((l) => l.id);
        const next = remaining[Math.min(Math.max(at - 1, 0), remaining.length - 1)];
        return withFocus({ ...t, root }, next);
      });
    }
    case "pane/focus":
      return mapTabs(state, (t) => (t.focusedPane !== action.id && findLeaf(t.root, action.id) ? withFocus(t, action.id) : t));
    case "pane/focusDir":
      return updateActiveTab(state, (t) => {
        const to = neighbor(t.root, t.focusedPane, action.dir);
        return to ? withFocus(t, to) : t;
      });
    case "pane/resize":
      return updateActiveTab(state, (t) => {
        const root = setRatio(t.root, action.splitId, action.ratio);
        return root === t.root ? t : { ...t, root };
      });
    case "pane/cwd":
      return mapTabs(state, (t) => {
        const leaf = findLeaf(t.root, action.id);
        if (!leaf) return t;
        // Empty or junk reports must never replace the last good directory.
        const next = acceptCwd(leaf.cwd, action.cwd);
        if (!next || leaf.cwd === next) return t;
        const root = mapLeaf(t.root, action.id, (l) => ({ ...l, cwd: next }));
        return { ...t, root, cwd: t.focusedPane === action.id ? next : t.cwd };
      });
  }
}

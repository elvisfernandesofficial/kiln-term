import { isColorId } from "./colors";
import { defaultSettings, sanitizeSettings, type Settings } from "./settings";

export interface Tab {
  id: string;
  title: string;
  /** Last known working directory; used to reopen the tab where it was. */
  cwd?: string;
  /** Accent colour id from colors.ts. */
  color?: string;
  /** Shell id (see shells.ts). Unset means the default shell. */
  shell?: string;
}

export interface Workspace {
  id: string;
  name: string;
  tabs: Tab[];
  activeTabId: string;
  createdAt: number;
  color?: string;
}

export interface AppState {
  version: 1;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  settings: Settings;
}

export type Action =
  | { type: "workspace/create"; name?: string }
  | { type: "workspace/rename"; id: string; name: string }
  | { type: "workspace/duplicate"; id: string }
  | { type: "workspace/delete"; id: string }
  | { type: "workspace/switch"; id: string }
  | { type: "workspace/color"; id: string; color?: string }
  | { type: "workspace/reorder"; from: number; to: number }
  | { type: "tab/add"; cwd?: string; shell?: string }
  | { type: "tab/close"; id: string }
  | { type: "tab/select"; id: string }
  | { type: "tab/rename"; id: string; title: string }
  | { type: "tab/duplicate"; id: string }
  | { type: "tab/closeOthers"; id: string }
  | { type: "tab/color"; id: string; color?: string }
  | { type: "tab/reorder"; from: number; to: number }
  | { type: "tab/cwd"; id: string; cwd: string }
  | { type: "settings/update"; patch: Partial<Settings> };

export const uid = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export function newTab(title = "Terminal", cwd?: string, shell?: string): Tab {
  return { id: uid(), title, cwd, shell };
}

export function newWorkspace(name: string): Workspace {
  const tab = newTab();
  return { id: uid(), name, tabs: [tab], activeTabId: tab.id, createdAt: Date.now() };
}

export function initialState(): AppState {
  const ws = newWorkspace("Default");
  return { version: 1, workspaces: [ws], activeWorkspaceId: ws.id, settings: defaultSettings() };
}

/** Validate and repair state read from disk; returns null if unusable. */
export function sanitize(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<AppState>;
  if (!Array.isArray(r.workspaces)) return null;
  const workspaces: Workspace[] = [];
  for (const w of r.workspaces) {
    if (!w || typeof w.id !== "string" || typeof w.name !== "string") continue;
    const tabs = (Array.isArray(w.tabs) ? w.tabs : [])
      .filter((t) => t && typeof t.id === "string")
      .map((t): Tab => ({
        id: t.id,
        title: typeof t.title === "string" ? t.title : "Terminal",
        cwd: typeof t.cwd === "string" ? t.cwd : undefined,
        color: isColorId(t.color) ? t.color : undefined,
        shell: typeof t.shell === "string" && t.shell && t.shell.length < 512 ? t.shell : undefined,
      }));
    if (tabs.length === 0) tabs.push(newTab());
    const activeTabId = tabs.some((t) => t.id === w.activeTabId) ? w.activeTabId : tabs[0].id;
    workspaces.push({
      id: w.id,
      name: w.name,
      tabs,
      activeTabId,
      createdAt: typeof w.createdAt === "number" ? w.createdAt : Date.now(),
      color: isColorId(w.color) ? w.color : undefined,
    });
  }
  if (workspaces.length === 0) return null;
  const activeWorkspaceId = workspaces.some((w) => w.id === r.activeWorkspaceId)
    ? (r.activeWorkspaceId as string)
    : workspaces[0].id;
  return { version: 1, workspaces, activeWorkspaceId, settings: sanitizeSettings(r.settings) };
}

function move<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function uniqueName(base: string, existing: Workspace[]): string {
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
        const copy = { ...t, id: uid() };
        idMap.set(t.id, copy.id);
        return copy;
      });
      const copy: Workspace = {
        id: uid(),
        name: uniqueName(`${src.name} copy`, state.workspaces),
        tabs,
        activeTabId: idMap.get(src.activeTabId) ?? tabs[0].id,
        createdAt: Date.now(),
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
    case "workspace/color": {
      const color = isColorId(action.color) ? action.color : undefined;
      return {
        ...state,
        workspaces: state.workspaces.map((w) => (w.id === action.id ? { ...w, color } : w)),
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
        const tab = newTab(`Terminal ${w.tabs.length + 1}`, action.cwd ?? here, action.shell ?? state.settings.defaultShell);
        return { ...w, tabs: [...w.tabs, tab], activeTabId: tab.id };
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
        const copy = { ...w.tabs[idx], id: uid() };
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
    case "tab/reorder":
      return updateActive(state, (w) => ({ ...w, tabs: move(w.tabs, action.from, action.to) }));
    case "settings/update":
      return { ...state, settings: sanitizeSettings({ ...state.settings, ...action.patch }) };
    case "tab/cwd": {
      const current = state.workspaces.flatMap((w) => w.tabs).find((t) => t.id === action.id);
      if (!current || current.cwd === action.cwd) return state;
      return {
        ...state,
        workspaces: state.workspaces.map((w) =>
          w.tabs.some((t) => t.id === action.id)
            ? { ...w, tabs: w.tabs.map((t) => (t.id === action.id ? { ...t, cwd: action.cwd } : t)) }
            : w,
        ),
      };
    }
  }
}

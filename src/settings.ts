import { defaultThemeId, themes } from "./themes";
import { sanitizeProfiles, type SshProfile } from "./ssh";
import { DEFAULT_ART_OPACITY, clampArtOpacity } from "./art";

export interface ActionDef {
  id: string;
  title: string;
  /** Default key combination; "Mod" is Cmd on macOS and Ctrl elsewhere. */
  defaultKey?: string;
}

export const ACTIONS: ActionDef[] = [
  { id: "palette.open", title: "Command palette", defaultKey: "Mod+K" },
  { id: "tab.new", title: "New tab", defaultKey: "Mod+Shift+T" },
  { id: "tab.newApi", title: "New API tab", defaultKey: "Mod+Shift+A" },
  { id: "tab.close", title: "Close tab", defaultKey: "Mod+Shift+W" },
  { id: "tab.rename", title: "Rename tab", defaultKey: "F2" },
  { id: "tab.next", title: "Next tab", defaultKey: "Ctrl+Tab" },
  { id: "tab.prev", title: "Previous tab", defaultKey: "Ctrl+Shift+Tab" },
  { id: "tab.moveLeft", title: "Move tab left", defaultKey: "Mod+Shift+PageUp" },
  { id: "tab.moveRight", title: "Move tab right", defaultKey: "Mod+Shift+PageDown" },
  { id: "pane.splitRight", title: "Split pane right", defaultKey: "Mod+Shift+D" },
  { id: "pane.splitDown", title: "Split pane down", defaultKey: "Mod+Shift+E" },
  { id: "pane.close", title: "Close pane", defaultKey: "Mod+Shift+X" },
  { id: "pane.focusLeft", title: "Focus pane to the left", defaultKey: "Mod+Alt+ArrowLeft" },
  { id: "pane.focusRight", title: "Focus pane to the right", defaultKey: "Mod+Alt+ArrowRight" },
  { id: "pane.focusUp", title: "Focus pane above", defaultKey: "Mod+Alt+ArrowUp" },
  { id: "pane.focusDown", title: "Focus pane below", defaultKey: "Mod+Alt+ArrowDown" },
  { id: "workspace.new", title: "New workspace", defaultKey: "Mod+Shift+N" },
  { id: "workspace.next", title: "Next workspace", defaultKey: "Mod+Shift+]" },
  { id: "workspace.prev", title: "Previous workspace", defaultKey: "Mod+Shift+[" },
  { id: "workspace.close", title: "Close workspace (keep it saved)", defaultKey: "Mod+Alt+W" },
  { id: "workspace.saved", title: "Open a saved workspace…", defaultKey: "Mod+Shift+O" },
  { id: "find.open", title: "Find in scrollback", defaultKey: "Mod+Shift+F" },
  { id: "snippets.open", title: "Insert a saved snippet", defaultKey: "Mod+Shift+S" },
  { id: "history.open", title: "Search command history", defaultKey: "Mod+Shift+H" },
  { id: "font.increase", title: "Increase font size", defaultKey: "Mod+=" },
  { id: "font.decrease", title: "Decrease font size", defaultKey: "Mod+-" },
  { id: "processes.open", title: "Running processes", defaultKey: "Mod+Shift+M" },
  { id: "settings.open", title: "Settings", defaultKey: "Mod+," },
  { id: "shortcuts.open", title: "Keyboard shortcuts" },
  { id: "help.open", title: "Help", defaultKey: "F1" },
  { id: "sidebar.toggle", title: "Show or hide sidebar", defaultKey: "Mod+Alt+B" },
  { id: "sidebar.collapse", title: "Collapse or expand sidebar to icons", defaultKey: "Mod+Shift+B" },
];

export interface Settings {
  themeId: string;
  fontSize: number;
  sidebarVisible: boolean;
  /** Show the sidebar as a narrow rail of icons instead of full names. */
  sidebarCollapsed: boolean;
  /** Shell id used for new terminals; unset means the system default. */
  defaultShell?: string;
  /** Also run startup commands when Kiln restores terminals at launch (otherwise only for new ones). */
  startupOnRestore: boolean;
  /** Check for new Kiln versions in the background (on by default). */
  autoUpdate: boolean;
  /** Saved SSH connections. Hold no passwords: ssh asks for those in the terminal. */
  sshProfiles: SshProfile[];
  /** How strong line-art backgrounds are (0.05 to 0.6). */
  artOpacity: number;
  /** Overrides by action id; an empty string means "unbound". */
  keybindings: Record<string, string>;
}

export const defaultSettings = (): Settings => ({
  themeId: defaultThemeId,
  fontSize: 14,
  sidebarVisible: true,
  sidebarCollapsed: false,
  startupOnRestore: false,
  autoUpdate: true,
  sshProfiles: [],
  artOpacity: DEFAULT_ART_OPACITY,
  keybindings: {},
});

export function sanitizeSettings(raw: unknown): Settings {
  const d = defaultSettings();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<Settings>;
  const keybindings: Record<string, string> = {};
  if (r.keybindings && typeof r.keybindings === "object") {
    for (const [k, v] of Object.entries(r.keybindings)) {
      if (ACTIONS.some((a) => a.id === k) && typeof v === "string") keybindings[k] = v;
    }
  }
  return {
    themeId: themes.some((t) => t.id === r.themeId) ? (r.themeId as string) : d.themeId,
    fontSize: typeof r.fontSize === "number" ? Math.min(32, Math.max(8, Math.round(r.fontSize))) : d.fontSize,
    sidebarVisible: typeof r.sidebarVisible === "boolean" ? r.sidebarVisible : d.sidebarVisible,
    sidebarCollapsed: typeof r.sidebarCollapsed === "boolean" ? r.sidebarCollapsed : d.sidebarCollapsed,
    startupOnRestore: typeof r.startupOnRestore === "boolean" ? r.startupOnRestore : d.startupOnRestore,
    autoUpdate: typeof r.autoUpdate === "boolean" ? r.autoUpdate : d.autoUpdate,
    artOpacity: typeof r.artOpacity === "number" && Number.isFinite(r.artOpacity) ? clampArtOpacity(r.artOpacity) : d.artOpacity,
    defaultShell: typeof r.defaultShell === "string" && r.defaultShell && r.defaultShell.length < 512 ? r.defaultShell : undefined,
    sshProfiles: sanitizeProfiles(r.sshProfiles),
    keybindings,
  };
}

export function bindingFor(settings: Settings, actionId: string): string {
  if (actionId in settings.keybindings) return settings.keybindings[actionId];
  return ACTIONS.find((a) => a.id === actionId)?.defaultKey ?? "";
}

export const isMac = (): boolean =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** Turn a keyboard event into a canonical combo like "Mod+Shift+T"; null for bare modifiers. */
export function comboFromEvent(e: KeyboardEvent, mac = isMac()): string | null {
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return null;
  const parts: string[] = [];
  const mod = mac ? e.metaKey : e.ctrlKey;
  if (mod) parts.push("Mod");
  // Physical Ctrl on macOS; the Windows/Super key elsewhere (named "Meta", never "Ctrl", so it cannot be mistaken for Mod).
  if (mac ? e.ctrlKey : e.metaKey) parts.push(mac ? "Ctrl" : "Meta");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  let key = e.key;
  if (key === " ") key = "Space";
  // With Shift held, symbol keys report the shifted glyph; normalise via the physical key.
  if (e.shiftKey && /^(Key|Digit)/.test(e.code)) key = e.code.replace(/^(Key|Digit)/, "");
  else if (e.shiftKey && e.code === "BracketLeft") key = "[";
  else if (e.shiftKey && e.code === "BracketRight") key = "]";
  else if (e.shiftKey && e.code === "Equal") key = "=";
  else if (e.shiftKey && e.code === "Minus") key = "-";
  else if (e.shiftKey && e.code === "Comma") key = ",";
  if (key.length === 1) key = key.toUpperCase();
  parts.push(key);
  return parts.join("+");
}

/** Resolve the action bound to an event, or null. */
export function actionForEvent(settings: Settings, e: KeyboardEvent, mac = isMac()): string | null {
  const combo = comboFromEvent(e, mac);
  if (!combo) return null;
  for (const a of ACTIONS) {
    const bound = bindingFor(settings, a.id);
    if (bound && normalizeCombo(bound, mac) === combo) return a.id;
  }
  return null;
}

const MOD_ORDER = ["Mod", "Ctrl", "Meta", "Alt", "Shift"];

/** Canonical form of a combo. Off macOS, "Ctrl" means the same key as "Mod", so it is folded into it. */
export function normalizeCombo(combo: string, mac = isMac()): string {
  const parts = combo.split("+");
  const key = parts.pop() ?? "";
  const mapped = parts.map((p) => (!mac && p === "Ctrl" ? "Mod" : p));
  const mods = MOD_ORDER.filter((m) => mapped.includes(m));
  return [...mods, key.length === 1 ? key.toUpperCase() : key].join("+");
}

const KEY_NAMES: Record<string, string> = {
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  PageUp: "PgUp",
  PageDown: "PgDn",
  Escape: "Esc",
};

/** How a combo is shown to people: "Ctrl+Shift+T" on Windows/Linux, "⇧⌘T" on macOS (Apple's order: ⌃ ⌥ ⇧ ⌘). */
export function displayCombo(combo: string, mac = isMac()): string {
  if (!combo) return "unbound";
  const parts = normalizeCombo(combo, mac).split("+");
  const key = parts.pop() ?? "";
  const keyText = KEY_NAMES[key] ?? key;
  if (mac) {
    const sym: Record<string, string> = { Ctrl: "⌃", Alt: "⌥", Shift: "⇧", Mod: "⌘", Meta: "⌘" };
    const order = ["Ctrl", "Alt", "Shift", "Mod", "Meta"];
    return order.filter((m) => parts.includes(m)).map((m) => sym[m]).join("") + keyText;
  }
  const names: Record<string, string> = { Mod: "Ctrl", Meta: mac ? "Cmd" : "Win" };
  return [...parts.map((p) => names[p] ?? p), keyText].join("+");
}

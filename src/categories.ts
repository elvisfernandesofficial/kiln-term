import { ACTIONS } from "./settings";
import { EXTRA_COMMANDS } from "./help";

/** Groups shown in the settings menu and the shortcuts page, in display order. */
export const CATEGORIES = [
  "Workspaces",
  "Tabs",
  "Panes",
  "Search & history",
  "Themes & colours",
  "Icons & backgrounds",
  "Snippets",
  "SSH",
  "Shells",
  "Processes",
  "Import & export",
  "Startup commands",
  "View",
  "Settings",
  "Help & updates",
] as const;
export type Category = (typeof CATEGORIES)[number];

const EXACT: Record<string, Category> = {
  "palette.open": "Settings",
  "settings.open": "Settings",
  "shortcuts.open": "Settings",
  "processes.open": "Processes",
  "help.open": "Help & updates",
  "update.check": "Help & updates",
  "debug.log": "Help & updates",
  "find.open": "Search & history",
  "history.open": "Search & history",
  "snippets.open": "Snippets",
  "snippets.manage": "Snippets",
  "ssh.manage": "SSH",
  "font.increase": "View",
  "font.decrease": "View",
  "sidebar.toggle": "View",
  "sidebar.collapse": "View",
  "ws.export": "Import & export",
  "ws.exportAll": "Import & export",
  "ws.import": "Import & export",
  "ws.rename": "Workspaces",
  "ws.icon": "Icons & backgrounds",
  "tab.icon": "Icons & backgrounds",
  "ws.art": "Icons & backgrounds",
  "pane.art": "Icons & backgrounds",
  "icon.clear": "Icons & backgrounds",
  "color.clear": "Themes & colours",
  "startup.set": "Startup commands",
  "startup.run": "Startup commands",
  "startup.review": "Startup commands",
  "tab.duplicate": "Tabs",
  "tab.newApi": "Tabs",
  "tab.closeOthers": "Tabs",
  "ws.duplicate": "Workspaces",
};

const PREFIX: [string, Category][] = [
  ["tabcolor:", "Themes & colours"],
  ["wscolor:", "Themes & colours"],
  ["theme:", "Themes & colours"],
  ["newshell:", "Shells"],
  ["splitshell:", "Shells"],
  ["ssh:", "SSH"],
  ["sshsplit:", "SSH"],
  ["ws:", "Workspaces"],
  ["savedws:", "Workspaces"],
  ["tab:", "Tabs"],
  ["workspace.", "Workspaces"],
  ["tab.", "Tabs"],
  ["pane.", "Panes"],
];

/** The group a palette command belongs to, by its id. */
export function categoryOf(id: string): Category {
  return EXACT[id] ?? PREFIX.find(([p]) => id.startsWith(p))?.[1] ?? "Settings";
}

/** True when the id is known on purpose (used by tests so new commands do not silently land in "Settings"). */
export function isCategorised(id: string): boolean {
  return id in EXACT || PREFIX.some(([p]) => id.startsWith(p));
}

export const ALL_STATIC_IDS = (): string[] => [...ACTIONS.map((a) => a.id), ...Object.keys(EXTRA_COMMANDS)];

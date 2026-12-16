import { ACTIONS, bindingFor, isMac, normalizeCombo, type Settings } from "./settings";

/**
 * Rules for choosing shortcuts. Kiln is a terminal, so some keys belong to the
 * program running inside it (Ctrl+C stops a command, Ctrl+D ends a shell...).
 * "blocked" keys cannot be bound; "warn" keys can, after a confirmation.
 */
export type KeyCheck =
  | { level: "ok" }
  | { level: "blocked"; reason: string }
  | { level: "warn"; reason: string };

const OK: KeyCheck = { level: "ok" };

/** Ctrl+letter keys that the terminal itself turns into control codes. */
const CTRL_BLOCKED: Record<string, string> = {
  C: "stops the running command",
  D: "ends the shell (end of input)",
  Z: "suspends the running command",
  "\\": "sends a quit signal",
  "[": "is the Esc key",
  I: "is the Tab key",
  M: "is the Enter key",
  J: "is the Enter key",
  H: "is Backspace",
  S: "pauses terminal output",
  Q: "resumes terminal output",
};
/** Ctrl+letter keys used by shell line editing and tools like vim, tmux and nano. */
const CTRL_WARN: Record<string, string> = {
  A: "moves to the start of the line (also tmux/screen prefix)",
  B: "moves back one character (also the tmux prefix)",
  E: "moves to the end of the line",
  F: "moves forward one character",
  K: "deletes to the end of the line",
  L: "clears the screen",
  N: "next history entry",
  P: "previous history entry",
  R: "searches command history",
  T: "swaps two characters",
  U: "deletes the line",
  W: "deletes a word",
  Y: "pastes deleted text",
  X: "is a prefix in many editors",
  O: "is used by editors such as nano",
  G: "is used by editors such as nano",
  V: "inserts the next key literally",
  _: "undoes in the shell",
};
const ALT_WARN = new Set(["B", "F", "D", "."]);

/** Check a combo (already in canonical form) against terminal and OS rules. */
export function checkCombo(combo: string, mac = isMac()): KeyCheck {
  const norm = normalizeCombo(combo, mac);
  const parts = norm.split("+");
  const key = parts.pop() ?? "";
  if (!key || ["Mod", "Ctrl", "Meta", "Alt", "Shift"].includes(key)) return { level: "blocked", reason: "Press a key together with the modifiers." };
  const has = (m: string) => parts.includes(m);
  const printable = key.length === 1;
  const isFkey = /^F([1-9]|1\d|2[0-4])$/.test(key);

  if (key === "Escape") return { level: "blocked", reason: "Esc cancels dialogs and is used by many terminal programs." };
  if (!mac && has("Meta")) return { level: "blocked", reason: "The Windows/Super key is reserved by the operating system." };
  if (!has("Mod") && !has("Ctrl") && !has("Alt") && !has("Meta")) {
    if (isFkey) return OK;
    return { level: "blocked", reason: "This key types text or moves around in the terminal. Add Ctrl/Cmd or Alt." };
  }
  // On Windows and Linux "Mod" is Ctrl. On macOS only a physical Ctrl reaches the terminal.
  const ctrlLike = mac ? has("Ctrl") : has("Mod");
  const hasShift = has("Shift");
  if (ctrlLike && !has("Alt") && !hasShift && printable) {
    const k = key.toUpperCase();
    if (k in CTRL_BLOCKED) return { level: "blocked", reason: `Ctrl+${k} ${CTRL_BLOCKED[k]} in the terminal.` };
    if (k in CTRL_WARN) return { level: "warn", reason: `Ctrl+${k} ${CTRL_WARN[k]}. Binding it hides that from programs in the terminal.` };
  }
  // Ctrl+Shift+C/V are the copy and paste keys of Windows Terminal and most Linux terminals.
  if (ctrlLike && hasShift && !has("Alt") && (key === "C" || key === "V")) {
    return { level: "blocked", reason: `Ctrl+Shift+${key} is ${key === "C" ? "copy" : "paste"} in the terminal.` };
  }
  if (!mac && has("Alt") && !ctrlLike && !hasShift && ALT_WARN.has(key)) {
    return { level: "warn", reason: `Alt+${key} is word movement in shells.` };
  }
  if (mac && has("Mod") && !has("Alt") && !hasShift && ["Q", "H", "M", "C", "V", "X", "A", "W", "N", "T"].includes(key)) {
    if (["Q", "H", "M"].includes(key)) return { level: "blocked", reason: `⌘${key} is reserved by macOS.` };
    return { level: "warn", reason: `⌘${key} is a standard macOS shortcut (copy, paste, new window...).` };
  }
  if (!mac && has("Alt") && (key === "F4" || key === "Tab")) return { level: "blocked", reason: `Alt+${key} is reserved by Windows.` };
  if (key === "F4" && ctrlLike && !mac) return { level: "warn", reason: "Ctrl+F4 closes windows in many apps." };
  return OK;
}

/** Other actions that currently use this combo. */
export function conflictsFor(settings: Settings, actionId: string, combo: string, mac = isMac()): string[] {
  const norm = normalizeCombo(combo, mac);
  if (!combo) return [];
  return ACTIONS.filter((a) => a.id !== actionId && bindingFor(settings, a.id) && normalizeCombo(bindingFor(settings, a.id), mac) === norm).map((a) => a.id);
}

/** Set (or clear) one action's key, dropping the override when it equals the default. */
export function withBinding(map: Record<string, string>, actionId: string, combo: string, mac = isMac()): Record<string, string> {
  const next = { ...map };
  const def = ACTIONS.find((a) => a.id === actionId)?.defaultKey ?? "";
  if (combo && def && normalizeCombo(combo, mac) === normalizeCombo(def, mac)) delete next[actionId];
  else next[actionId] = combo;
  return next;
}

/** Remove one action's override so it uses its default again. */
export function withoutBinding(map: Record<string, string>, actionId: string): Record<string, string> {
  const next = { ...map };
  delete next[actionId];
  return next;
}

/** Whether an action's key differs from the shipped default. */
export const isCustomized = (settings: Settings, actionId: string): boolean => actionId in settings.keybindings;

export const FILE_KIND = "kiln-keybindings";

export function exportBindings(settings: Settings): string {
  return JSON.stringify({ kind: FILE_KIND, version: 1, keybindings: settings.keybindings }, null, 2) + "\n";
}

export type ParsedBindings =
  | { ok: true; keybindings: Record<string, string>; skipped: string[] }
  | { ok: false; error: string };

const VALID_KEY = /^(Mod\+|Ctrl\+|Meta\+|Alt\+|Shift\+)*([^+\s]|[A-Za-z][A-Za-z0-9]+|\+)$/;

/** Read a bindings file. Unknown actions and unsafe/blocked keys are skipped and listed, never applied. */
export function parseBindings(text: string, mac = isMac()): ParsedBindings {
  if (text.length > 200_000) return { ok: false, error: "That file is too large." };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  if (!data || typeof data !== "object") return { ok: false, error: "That does not look like a Kiln keybindings file." };
  const d = data as { kind?: unknown; keybindings?: unknown };
  if (d.kind !== FILE_KIND || !d.keybindings || typeof d.keybindings !== "object" || Array.isArray(d.keybindings))
    return { ok: false, error: "That does not look like a Kiln keybindings file." };
  const keybindings: Record<string, string> = {};
  const skipped: string[] = [];
  for (const [id, v] of Object.entries(d.keybindings as Record<string, unknown>)) {
    if (!ACTIONS.some((a) => a.id === id)) { skipped.push(`${id} (unknown action)`); continue; }
    if (typeof v !== "string") { skipped.push(`${id} (not a key)`); continue; }
    if (v === "") { keybindings[id] = ""; continue; }
    if (!VALID_KEY.test(v)) { skipped.push(`${id} (invalid key "${v.slice(0, 30)}")`); continue; }
    const check = checkCombo(v, mac);
    if (check.level === "blocked") { skipped.push(`${id} (${v}: ${check.reason})`); continue; }
    keybindings[id] = normalizeCombo(v, mac);
  }
  return { ok: true, keybindings, skipped };
}

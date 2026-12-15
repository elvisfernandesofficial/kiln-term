/** Startup commands: text a terminal types into its shell once the shell is ready. */

export const MAX_STARTUP_LINES = 20;
export const MAX_STARTUP_CHARS = 4000;

/**
 * Normalise a startup command typed by the user or read from a file.
 * Keeps printable text, tabs and line breaks; drops every other control
 * character (including escape sequences). Returns undefined when nothing is left.
 */
export function cleanStartup(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const lines = raw
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, "")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (lines.length === 0) return undefined;
  let text = lines.slice(0, MAX_STARTUP_LINES).join("\n");
  if (text.length > MAX_STARTUP_CHARS) text = text.slice(0, MAX_STARTUP_CHARS);
  return text.trim() ? text : undefined;
}

/** The keystrokes for a startup command: each non-empty line followed by Enter. */
export function startupInput(command: string): string {
  const lines = command.split("\n").filter((l) => l.trim());
  return lines.length ? lines.join("\r") + "\r" : "";
}

/** One-line description for tooltips and lists. */
export function startupSummary(command: string): string {
  const lines = command.split("\n").filter((l) => l.trim());
  const first = lines[0] ?? "";
  return lines.length > 1 ? `${first} (+${lines.length - 1} more)` : first;
}

/**
 * Whether a pane runs its startup command when its shell starts.
 * `restored` panes (loaded from the saved state at launch) only run it when the
 * user opted in; a restarted shell and panes created this session always do.
 */
export function shouldRunStartup(o: {
  command?: string;
  trusted: boolean;
  restored: boolean;
  onRestore: boolean;
  restart: boolean;
}): boolean {
  if (!o.command || !o.trusted) return false;
  if (o.restart) return true;
  return !o.restored || o.onRestore;
}

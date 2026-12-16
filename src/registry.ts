import type { Terminal } from "@xterm/xterm";
import type { SearchAddon } from "@xterm/addon-search";

export interface TerminalHandle {
  term: Terminal;
  search: SearchAddon;
  /** Send text to the shell as if typed. */
  write(data: string): void;
  /** Id of the running shell process, or null before it starts. */
  ptyId(): string | null;
}

/** Live terminals by tab id, so app-level features (find, history, palette) can reach them. */
const handles = new Map<string, TerminalHandle>();

export const registerTerminal = (id: string, h: TerminalHandle): void => void handles.set(id, h);
export const unregisterTerminal = (id: string): void => void handles.delete(id);
export const getTerminal = (id: string): TerminalHandle | undefined => handles.get(id);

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

/** Which shell process (pty id) each pane is running right now, so the processes panel can name a pane. */
const ptys = new Map<string, string>();

export const registerPty = (paneId: string, ptyId: string): void => void ptys.set(paneId, ptyId);
export const unregisterPty = (paneId: string): void => void ptys.delete(paneId);
export const ptyOfPane = (paneId: string): string | undefined => ptys.get(paneId);
export const paneOfPty = (ptyId: string): string | undefined => [...ptys].find(([, p]) => p === ptyId)?.[0];
/** The pty ids of the given panes that have a running shell (what close-workspace passes to `procs_under`). */
export const ptysOfPanes = (paneIds: string[]): string[] => paneIds.flatMap((p) => (ptys.has(p) ? [ptys.get(p)!] : []));

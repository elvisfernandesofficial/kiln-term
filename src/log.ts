import { invoke } from "@tauri-apps/api/core";

/** Append a line to the debug log file (see "Show debug log location" in the palette). */
export function debugLog(line: string): void {
  try {
    void invoke("debug_log", { line }).catch(() => {});
  } catch {
    /* logging must never break the app */
  }
}

export const debugLogPath = (): Promise<string | null> =>
  invoke<string | null>("debug_log_path").catch(() => null);

import { Channel, invoke } from "@tauri-apps/api/core";
import type { SshTarget } from "./ssh";

type PtyEvent =
  | { kind: "data"; data: string }
  | { kind: "exit"; code: number | null }
  | { kind: "cwdFallback"; requested: string; used: string | null };

export interface PtyHandle {
  id: string;
  write(data: string): Promise<void>;
  resize(cols: number, rows: number): Promise<void>;
  kill(): Promise<void>;
}

export interface SpawnOptions {
  cols: number;
  rows: number;
  cwd?: string;
  shell?: string;
  /** Connect with ssh instead of starting a shell. */
  ssh?: SshTarget;
  onData: (bytes: Uint8Array) => void;
  onExit: (code: number | null) => void;
  /** The saved directory could not be used; the shell started in `used` (home) instead. */
  onCwdFallback?: (requested: string, used: string | null) => void;
}

function decode(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function spawnPty(opts: SpawnOptions): Promise<PtyHandle> {
  const onEvent = new Channel<PtyEvent>();
  onEvent.onmessage = (ev) => {
    if (ev.kind === "data") opts.onData(decode(ev.data));
    else if (ev.kind === "cwdFallback") opts.onCwdFallback?.(ev.requested, ev.used);
    else opts.onExit(ev.code);
  };
  const id = await invoke<string>("pty_spawn", {
    cols: opts.cols,
    rows: opts.rows,
    cwd: opts.cwd ?? null,
    shell: opts.shell ?? null,
    ssh: opts.ssh ?? null,
    onEvent,
  });
  return {
    id,
    write: (data) => invoke("pty_write", { id, data }),
    resize: (cols, rows) => invoke("pty_resize", { id, cols, rows }),
    kill: () => invoke("pty_kill", { id }),
  };
}

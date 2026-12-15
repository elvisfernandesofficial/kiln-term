import type { PtyHandle, SpawnOptions } from "./pty";

type Spawn = (opts: SpawnOptions) => Promise<PtyHandle>;

export interface SessionOptions extends SpawnOptions {
  /** Called once the shell exists (after any queued input has been sent). */
  onReady?: (h: PtyHandle) => void;
  onError?: (e: unknown) => void;
  onKill?: (id: string, why: "disposed-before-ready" | "disposed") => void;
  onFirstOutput?: () => void;
  /** Keystrokes to type once the shell has settled (a startup command). */
  startup?: string;
  /** Called after the startup command was typed. */
  onStartupSent?: () => void;
}

/** The shell counts as ready once it has been quiet this long after printing. */
export const STARTUP_IDLE_MS = 300;
/** Give up waiting for a quiet moment after this long and type anyway. */
export const STARTUP_MAX_MS = 4000;

/**
 * One shell attached to one terminal view.
 *
 * Output can reach the terminal before `spawn` has returned the pty handle, and
 * the terminal answers some of that output itself (on Windows the console host
 * asks for the cursor position and waits for the reply). So input is queued
 * until the handle exists, never dropped.
 *
 * The spawn itself is deferred one tick: React StrictMode mounts, unmounts and
 * mounts again straight away, and the first mount must not start a shell that
 * is thrown away. Disposing only ever kills the shell this session created.
 */
export class PtySession {
  private handle: PtyHandle | null = null;
  private queued: string[] = [];
  private size: { cols: number; rows: number };
  private disposed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private gotOutput = false;
  private exited = false;
  private startupPending = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly opts: SessionOptions,
    private readonly spawn: Spawn,
  ) {
    this.size = { cols: opts.cols, rows: opts.rows };
    this.timer = setTimeout(() => this.start(), 0);
  }

  get id(): string | null {
    return this.handle?.id ?? null;
  }
  get hasOutput(): boolean {
    return this.gotOutput;
  }
  get isExited(): boolean {
    return this.exited;
  }

  private start(): void {
    this.timer = null;
    if (this.disposed) return;
    this.spawn({
      ...this.opts,
      cols: this.size.cols,
      rows: this.size.rows,
      onData: (b) => {
        if (this.disposed) return;
        if (!this.gotOutput) {
          this.gotOutput = true;
          this.opts.onFirstOutput?.();
        }
        this.opts.onData(b);
        if (this.startupPending && this.handle) this.armIdle();
      },
      onExit: (code) => {
        if (this.disposed) return;
        this.exited = true;
        this.handle = null;
        this.cancelStartup();
        this.opts.onExit(code);
      },
      onCwdFallback: (a, b) => {
        if (!this.disposed) this.opts.onCwdFallback?.(a, b);
      },
    }).then(
      (h) => {
        if (this.disposed) {
          this.opts.onKill?.(h.id, "disposed-before-ready");
          void h.kill();
          return;
        }
        if (this.exited) return;
        this.handle = h;
        const q = this.queued;
        this.queued = [];
        void h.resize(this.size.cols, this.size.rows);
        for (const d of q) void h.write(d);
        this.opts.onReady?.(h);
        if (this.opts.startup) this.armStartup();
      },
      (e) => {
        if (!this.disposed) this.opts.onError?.(e);
      },
    );
  }

  private armStartup(): void {
    this.startupPending = true;
    this.maxTimer = setTimeout(() => this.sendStartup(), STARTUP_MAX_MS);
    // If the shell has already printed something, wait for it to go quiet;
    // otherwise the first output starts the wait.
    if (this.gotOutput) this.armIdle();
  }

  private armIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.sendStartup(), STARTUP_IDLE_MS);
  }

  private cancelStartup(): void {
    this.startupPending = false;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.maxTimer) clearTimeout(this.maxTimer);
    this.idleTimer = this.maxTimer = null;
  }

  private sendStartup(): void {
    if (!this.startupPending) return;
    this.cancelStartup();
    if (this.disposed || this.exited || !this.handle || !this.opts.startup) return;
    void this.handle.write(this.opts.startup);
    this.opts.onStartupSent?.();
  }

  write(d: string): void {
    if (this.disposed || this.exited) return;
    if (this.handle) void this.handle.write(d);
    else this.queued.push(d);
  }

  resize(cols: number, rows: number): void {
    this.size = { cols, rows };
    if (this.handle) void this.handle.resize(cols, rows);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelStartup();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.queued = [];
    if (this.handle) {
      this.opts.onKill?.(this.handle.id, "disposed");
      void this.handle.kill();
      this.handle = null;
    }
  }
}

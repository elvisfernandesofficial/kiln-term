/** Rules that keep a pane's last known directory from being overwritten by junk. */

const isWinDrive = (p: string) => /^[A-Za-z]:([\\/]|$)/.test(p);

/** A directory string worth remembering, or null. */
export function cleanCwd(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const p = raw.trim();
  // eslint-disable-next-line no-control-regex
  if (!p || p.length > 4096 || /[\u0000-\u001f]/.test(p)) return null;
  if (!/^([A-Za-z]:|\/|\\\\)/.test(p)) return null; // must be absolute
  return p;
}

/**
 * The value to store when a shell reports `next` and `prev` is remembered:
 * `next` if it is usable, otherwise null (keep `prev`).
 */
export function acceptCwd(prev: string | undefined, next: unknown): string | null {
  const n = cleanCwd(next);
  if (!n) return null;
  // A bare "/" after a Windows drive path is a path-translation glitch, not a move.
  if (n === "/" && prev && isWinDrive(prev)) return null;
  return n;
}

/**
 * Decides whether directory reports from a shell should be recorded. When a
 * shell had to start somewhere else than the saved directory (deleted folder,
 * unplugged drive, offline share) the saved value is kept until the user
 * actually types something, so just opening and closing the app cannot lose it.
 */
export class CwdTracker {
  private holding = false;
  /** The shell started somewhere other than the saved directory. */
  fellBack(): void {
    this.holding = true;
  }
  /** The user typed something into the shell. */
  input(): void {
    this.holding = false;
  }
  /** A fresh shell is being started (e.g. restart). */
  reset(): void {
    this.holding = false;
  }
  get isHolding(): boolean {
    return this.holding;
  }
  /** Returns the directory to store, or null to ignore this report. */
  report(prev: string | undefined, next: unknown): string | null {
    if (this.holding) return null;
    return acceptCwd(prev, next);
  }
}

/**
 * SSH profiles. A profile only holds how to reach a machine (host, user, port,
 * the path of a key file, a jump host). Passwords and key passphrases are never
 * stored: `ssh` asks for them in the terminal each time.
 */

export interface SshTarget {
  host: string;
  user?: string;
  port?: number;
  /** Path of a private key file, not the key itself. */
  identity?: string;
  /** Jump host(s), as `ssh -J` takes them. */
  jump?: string;
}

export interface SshProfile extends SshTarget {
  id: string;
  name: string;
}

export const MAX_PROFILES = 100;

const NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const text = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t && t.length <= max && !/[\0\r\n]/.test(t) ? t : undefined;
};

/** Message for the first problem with a target, or null if it can be used. Mirrors the checks in ssh.rs. */
export function sshProblem(t: Partial<SshTarget>): string | null {
  const host = (t.host ?? "").trim();
  if (!host) return "Enter a host.";
  if (!/^[A-Za-z0-9_][A-Za-z0-9._:-]*$/.test(host)) return "The host must be a name or IP address, for example example.com.";
  if (t.user?.trim() && !NAME.test(t.user.trim())) return "The user name has characters that are not allowed.";
  if (t.port !== undefined && !(Number.isInteger(t.port) && t.port >= 1 && t.port <= 65535)) return "The port must be between 1 and 65535.";
  if (t.jump?.trim() && !/^[A-Za-z0-9_][A-Za-z0-9._:@,[\]-]*$/.test(t.jump.trim())) return "The jump host has characters that are not allowed.";
  if (t.identity && /[\0\r\n]/.test(t.identity)) return "The key file path is not valid.";
  return null;
}

/** Clean a target read from disk; null if it is unusable. */
export function cleanTarget(raw: unknown): SshTarget | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const t: SshTarget = { host: text(r.host, 255) ?? "" };
  const user = text(r.user, 64);
  if (user) t.user = user;
  if (typeof r.port === "number" && Number.isInteger(r.port)) t.port = r.port;
  const identity = text(r.identity, 1024);
  if (identity) t.identity = identity;
  const jump = text(r.jump, 512);
  if (jump) t.jump = jump;
  return sshProblem(t) ? null : t;
}

export function sanitizeProfiles(raw: unknown): SshProfile[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SshProfile[] = [];
  for (const p of raw) {
    if (out.length >= MAX_PROFILES) break;
    const t = cleanTarget(p);
    const id = text((p as { id?: unknown })?.id, 100);
    if (!t || !id || seen.has(id)) continue;
    seen.add(id);
    out.push({ ...t, id, name: text((p as { name?: unknown }).name, 100) ?? describe(t) });
  }
  return out;
}

/** `user@host:port` for display. */
export function describe(t: SshTarget): string {
  return `${t.user ? `${t.user}@` : ""}${t.host}${t.port && t.port !== 22 ? `:${t.port}` : ""}`;
}

/** The part of a profile a pane keeps (the profile may be edited or deleted later). */
export function targetOf(p: SshProfile): SshTarget {
  const { id: _id, name: _name, ...t } = p;
  return t;
}

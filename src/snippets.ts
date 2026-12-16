/**
 * Saved command snippets: named commands you can insert or run from the palette.
 *
 * Snippets are plain text. Nothing here runs a command; the app only types a
 * snippet into a terminal when the user picks it.
 */
import { cleanStartup, startupInput } from "./startup";

export const SNIPPET_FORMAT = "kiln-snippets";
export const SNIPPET_VERSION = 1;

export const SNIPPET_LIMITS = { count: 500, name: 100, fileChars: 1_000_000 };

export interface Snippet {
  id: string;
  name: string;
  /** One or more lines; each non-empty line is sent followed by Enter when the snippet is run. */
  command: string;
}

export interface SnippetFile {
  format: typeof SNIPPET_FORMAT;
  version: number;
  exportedAt?: string;
  snippets: { name: string; command: string }[];
}

const cleanName = (v: unknown): string | undefined => {
  if (typeof v !== "string") return undefined;
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, SNIPPET_LIMITS.name);
  return t || undefined;
};

/** Clean one snippet's fields; undefined when the name or command is empty. */
export function cleanSnippet(name: unknown, command: unknown): { name: string; command: string } | undefined {
  const n = cleanName(name);
  const c = cleanStartup(command);
  return n && c ? { name: n, command: c } : undefined;
}

/** Validate snippets read from the saved state. Repairs what it can, drops the rest. */
export function sanitizeSnippets(raw: unknown): Snippet[] {
  if (!Array.isArray(raw)) return [];
  const out: Snippet[] = [];
  const seen = new Set<string>();
  for (const s of raw) {
    if (!s || typeof s !== "object") continue;
    const r = s as Record<string, unknown>;
    const clean = cleanSnippet(r.name, r.command);
    if (!clean) continue;
    let id = typeof r.id === "string" && r.id && r.id.length < 100 ? r.id : "";
    if (!id || seen.has(id)) id = `s-${out.length}-${Math.random().toString(36).slice(2, 8)}`;
    seen.add(id);
    out.push({ id, ...clean });
    if (out.length >= SNIPPET_LIMITS.count) break;
  }
  return out;
}

export const exportSnippets = (snippets: Snippet[], now = new Date()): SnippetFile => ({
  format: SNIPPET_FORMAT,
  version: SNIPPET_VERSION,
  exportedAt: now.toISOString(),
  snippets: snippets.map(({ name, command }) => ({ name, command })),
});

export const stringifySnippets = (f: SnippetFile): string => JSON.stringify(f, null, 2) + "\n";

export type SnippetParse = { ok: true; snippets: { name: string; command: string }[]; skipped: number } | { ok: false; error: string };

/** Parse a snippet file's text. Never throws and never runs anything. */
export function parseSnippets(text: string): SnippetParse {
  if (text.length > SNIPPET_LIMITS.fileChars) return { ok: false, error: "The file is too large to be a snippet file." };
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return { ok: false, error: "This is not a valid JSON file." };
  }
  if (!raw || typeof raw !== "object" || (raw as { format?: unknown }).format !== SNIPPET_FORMAT) {
    return { ok: false, error: "This is not a Kiln snippet file." };
  }
  const r = raw as { version?: unknown; snippets?: unknown };
  if (typeof r.version !== "number" || !Number.isInteger(r.version) || r.version < 1) return { ok: false, error: "The file has no valid version number." };
  if (r.version > SNIPPET_VERSION) {
    return { ok: false, error: `This file was made by a newer version of Kiln (file format ${r.version}). Update Kiln, then try again.` };
  }
  if (!Array.isArray(r.snippets) || r.snippets.length === 0) return { ok: false, error: "The file contains no snippets." };
  const snippets: { name: string; command: string }[] = [];
  let skipped = 0;
  for (const s of r.snippets) {
    const o = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
    const clean = cleanSnippet(o.name, o.command);
    if (clean && snippets.length < SNIPPET_LIMITS.count) snippets.push(clean);
    else skipped++;
  }
  if (snippets.length === 0) return { ok: false, error: "The file contains no usable snippets." };
  return { ok: true, snippets, skipped };
}

/**
 * Merge imported snippets into the existing list. A snippet with the same name
 * and command as an existing one is skipped; a same name with a different
 * command is kept as a second entry (the user can delete either).
 */
export function mergeSnippets(
  existing: Snippet[],
  incoming: { name: string; command: string }[],
  newId: () => string,
): { snippets: Snippet[]; added: number } {
  const out = [...existing];
  let added = 0;
  for (const s of incoming) {
    if (out.length >= SNIPPET_LIMITS.count) break;
    if (out.some((e) => e.name === s.name && e.command === s.command)) continue;
    out.push({ id: newId(), ...s });
    added++;
  }
  return { snippets: out, added };
}

/** Keystrokes that run a snippet: every non-empty line followed by Enter. */
export const snippetRunInput = (s: Pick<Snippet, "command">): string => startupInput(s.command);

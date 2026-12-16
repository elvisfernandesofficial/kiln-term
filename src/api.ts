/**
 * The API tab: saved requests ("endpoints"), environments with variables, and
 * the results of the requests that were sent.
 *
 * Everything here is plain data plus pure helpers. Requests are sent by the
 * Rust side (see apiSend.ts and src-tauri/src/http.rs); nothing in this file
 * touches the network.
 */

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
export type Method = (typeof METHODS)[number];

export const API_LIMITS = {
  endpoints: 500,
  envs: 50,
  vars: 200,
  cards: 200,
  /** Results kept per request (pinned ones are kept on top of this). */
  perRequest: 20,
  rows: 100,
  name: 200,
  url: 4096,
  value: 8192,
  notes: 10_000,
  body: 100_000,
  checks: 20,
};

export interface KV {
  k: string;
  v: string;
  on: boolean;
}

export type CheckKind = "status" | "has" | "ms";

/** A simple check shown as a tick or cross on each result. No scripting. */
export interface Check {
  t: CheckKind;
  v: string;
}

export interface Endpoint {
  id: string;
  name: string;
  group: string;
  method: Method;
  /** May contain {{variables}}. */
  url: string;
  notes: string;
  params: KV[];
  headers: KV[];
  body: string;
  checks: Check[];
}

export interface EnvVar {
  k: string;
  v: string;
}

export interface Env {
  id: string;
  name: string;
  vars: EnvVar[];
}

export interface CheckResult {
  ok: boolean;
  label: string;
}

/** One answer in the feed. */
export interface Card {
  id: string;
  at: number;
  /** The request as it was sent, before variables were filled in. */
  ep: Endpoint;
  /** Address after variables and params were filled in. */
  url: string;
  /** Body sent, after variables were filled in. */
  sent: string;
  /** Environment name at the time. */
  env: string;
  status?: number;
  statusText?: string;
  ms: number;
  size: number;
  headers: [string, string][];
  /** Response text (pretty-printed when it is JSON). */
  body: string;
  binary?: boolean;
  truncated?: boolean;
  /** Set when the request could not be sent or got no answer. */
  error?: string;
  pinned?: boolean;
  checks: CheckResult[];
}

export interface ApiPane {
  endpoints: Endpoint[];
  envs: Env[];
  /** Id of the environment in use. */
  env: string;
  /** Id of the endpoint open in the editor. */
  selected?: string;
  cards: Card[];
}

let counter = 0;
export const apiId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function newEndpoint(over: Partial<Endpoint> = {}): Endpoint {
  return { id: apiId(), name: "New endpoint", group: "General", method: "GET", url: "{{baseUrl}}/", notes: "", params: [], headers: [], body: "", checks: [], ...over };
}

export function newEnv(name = "local", baseUrl = "http://localhost:3000"): Env {
  return { id: apiId(), name, vars: [{ k: "baseUrl", v: baseUrl }] };
}

export function newApiPane(): ApiPane {
  const env = newEnv();
  return { endpoints: [], envs: [env], env: env.id, cards: [] };
}

// ---------- variables ----------

const VAR = /\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}/g;

export const varMap = (env: Env | undefined): Map<string, string> => new Map((env?.vars ?? []).filter((v) => v.k.trim()).map((v) => [v.k.trim(), v.v]));

/** Names used as {{name}} in a text. */
export function varsIn(text: string): string[] {
  return [...new Set([...text.matchAll(VAR)].map((m) => m[1]))];
}

/** Fill in {{variables}}; unknown ones are left as they are. */
export function fill(text: string, vars: ReadonlyMap<string, string>): string {
  return text.replace(VAR, (whole, name: string) => (vars.has(name) ? (vars.get(name) as string) : whole));
}

// ---------- building the request ----------

export interface Prepared {
  method: Method;
  url: string;
  headers: [string, string][];
  body?: string;
  /** Variables that were used but are not set in the environment. */
  missing: string[];
}

const enabled = (rows: KV[]) => rows.filter((r) => r.on && r.k.trim());
const hasHeader = (hs: [string, string][], name: string) => hs.some(([k]) => k.toLowerCase() === name.toLowerCase());

export function looksLikeJson(text: string): boolean {
  const t = text.trim();
  if (!(t.startsWith("{") || t.startsWith("["))) return false;
  try {
    JSON.parse(t);
    return true;
  } catch {
    return false;
  }
}

/** Turn an endpoint and an environment into what is sent. */
export function prepare(ep: Endpoint, env: Env | undefined): Prepared {
  const vars = varMap(env);
  const used = new Set<string>();
  const use = (t: string) => {
    varsIn(t).forEach((n) => used.add(n));
    return fill(t, vars);
  };
  let url = use(ep.url.trim());
  const query = enabled(ep.params)
    .map((p) => `${encodeURIComponent(use(p.k))}=${encodeURIComponent(use(p.v))}`)
    .join("&");
  if (query) url += (url.includes("?") ? "&" : "?") + query;
  const headers: [string, string][] = enabled(ep.headers).map((h) => [use(h.k.trim()), use(h.v)]);
  const canHaveBody = ep.method !== "GET" && ep.method !== "HEAD";
  const body = canHaveBody && ep.body.trim() ? use(ep.body) : undefined;
  if (body !== undefined && !hasHeader(headers, "content-type") && looksLikeJson(body)) headers.push(["Content-Type", "application/json"]);
  return { method: ep.method, url, headers, body, missing: [...used].filter((n) => !vars.has(n)) };
}

// ---------- the one-line bar ----------

/** Split a command line like a shell would: quotes, backslashes and line continuations. */
export function shellSplit(input: string): string[] {
  const out: string[] = [];
  let cur = "";
  let has = false;
  let quote: "'" | '"' | null = null;
  const s = input.replace(/\\\r?\n/g, " ");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote === "'") {
      if (c === "'") quote = null;
      else cur += c;
    } else if (quote === '"') {
      if (c === '"') quote = null;
      else if (c === "\\" && i + 1 < s.length && /["\\$`]/.test(s[i + 1])) cur += s[++i];
      else cur += c;
    } else if (c === "'" || c === '"') {
      quote = c;
      has = true;
    } else if (c === "\\" && i + 1 < s.length) {
      cur += s[++i];
      has = true;
    } else if (/\s/.test(c)) {
      if (cur || has) out.push(cur);
      cur = "";
      has = false;
    } else {
      cur += c;
      has = true;
    }
  }
  if (cur || has) out.push(cur);
  return out;
}

/** "localhost:3000/x", "example.com/x" or "10.0.0.1:80": a host without a scheme. A bare word is a path. */
const HOSTLIKE = /^(?:localhost|[\w-]+(?:\.[\w-]+)+|[\w.-]+(?=:\d))(?::\d+)?(?:\/|$)/i;

const isMethod = (m: string): m is Method => (METHODS as readonly string[]).includes(m.toUpperCase());

export interface ParsedLine {
  method: Method;
  url: string;
  headers: KV[];
  body: string;
}

/** Parse "curl ..." into a request. Flags that do not matter here are ignored. */
export function parseCurl(line: string): ParsedLine | null {
  const t = shellSplit(line.trim());
  if (t[0] !== "curl") return null;
  let method: string | undefined;
  let url = "";
  const headers: KV[] = [];
  const data: string[] = [];
  const needsValue = new Set(["-X", "--request", "-H", "--header", "-d", "--data", "--data-raw", "--data-binary", "--data-ascii", "--url", "-u", "--user", "-A", "--user-agent", "-o", "--output", "-m", "--max-time", "-e", "--referer", "-b", "--cookie"]);
  for (let i = 1; i < t.length; i++) {
    const a = t[i];
    const eq = a.startsWith("--") && a.includes("=") ? a.indexOf("=") : -1;
    const flag = eq > 0 ? a.slice(0, eq) : a;
    const val = (): string => (eq > 0 ? a.slice(eq + 1) : (t[++i] ?? ""));
    if (flag === "-X" || flag === "--request") method = val();
    else if (flag === "-H" || flag === "--header") {
      const h = val();
      const at = h.indexOf(":");
      if (at > 0) headers.push({ k: h.slice(0, at).trim(), v: h.slice(at + 1).trim(), on: true });
    } else if (["-d", "--data", "--data-raw", "--data-binary", "--data-ascii"].includes(flag)) data.push(val());
    else if (flag === "--url") url = val();
    else if (flag === "-A" || flag === "--user-agent") headers.push({ k: "User-Agent", v: val(), on: true });
    else if (needsValue.has(flag)) val();
    else if (/^-[A-Za-z]{2,}$/.test(a)) continue; // combined flags such as -sS
    else if (a.startsWith("-")) continue;
    else if (!url) url = a;
  }
  if (!url) return null;
  const body = data.join("&");
  const m = (method ?? (body ? "POST" : "GET")).toUpperCase();
  return { method: isMethod(m) ? (m as Method) : "GET", url, headers, body };
}

/**
 * Read what was typed in the bar: "GET /users", "/users", "POST /users {"a":1}",
 * a full address, or a curl command. A path is placed after {{baseUrl}}.
 */
export function parseLine(line: string): ParsedLine | null {
  const s = line.trim();
  if (!s) return null;
  if (/^curl(\s|$)/.test(s)) return parseCurl(s);
  const m = s.match(/^(?:([A-Za-z]+)\s+)?(\S+)(?:\s+([\s\S]*))?$/);
  if (!m) return null;
  let method: string = "GET";
  let target = m[2];
  let rest = m[3] ?? "";
  if (m[1]) {
    if (isMethod(m[1])) method = m[1].toUpperCase();
    else {
      // Not a method: the first word is the address (for example "localhost:3000/x").
      target = m[1];
      rest = (m[2] + (m[3] ? " " + m[3] : "")).trim();
    }
  }
  if (target.startsWith("/")) target = "{{baseUrl}}" + target;
  else if (!/^(https?:\/\/|\{\{)/i.test(target)) target = HOSTLIKE.test(target) ? "http://" + target : "{{baseUrl}}/" + target;
  return { method: method as Method, url: target, headers: [], body: rest.trim() };
}

// ---------- copy as curl ----------

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export function toCurl(p: { method: string; url: string; headers: [string, string][]; body?: string }): string {
  const parts = ["curl"];
  if (p.method !== "GET") parts.push("-X", p.method);
  parts.push(q(p.url));
  for (const [k, v] of p.headers) parts.push("-H", q(`${k}: ${v}`));
  if (p.body) parts.push("-d", q(p.body));
  return parts.join(" ");
}

// ---------- results ----------

/** Pretty-print JSON; anything else is returned as it came. */
export function prettyBody(body: string): string {
  const t = body.trim();
  if (!(t.startsWith("{") || t.startsWith("["))) return body;
  try {
    return JSON.stringify(JSON.parse(t), null, 2);
  } catch {
    return body;
  }
}

export function runChecks(checks: Check[], res: { status?: number; ms: number; body: string }): CheckResult[] {
  return checks.map((c) => {
    if (c.t === "status") return { ok: String(res.status ?? "") === c.v.trim(), label: `status is ${c.v.trim()}` };
    if (c.t === "has") return { ok: c.v.trim() !== "" && res.body.includes(c.v.trim()), label: `body contains ${c.v.trim()}` };
    const limit = Number(c.v);
    return { ok: Number.isFinite(limit) && res.ms < limit, label: `faster than ${c.v.trim()} ms` };
  });
}

/** Requests typed in the bar get an id with this prefix; they are not in the endpoint list. */
export const QUICK_PREFIX = "quick:";
export const isQuick = (ep: Pick<Endpoint, "id">): boolean => ep.id.startsWith(QUICK_PREFIX);

/** Cards that belong to the same request: saved ones by id, quick ones by method and address. */
export const cardKey = (c: Pick<Card, "ep" | "url">): string => (isQuick(c.ep) ? `q:${c.ep.method} ${c.url}` : `e:${c.ep.id}`);

/** Newest-last list; the older card with the same key as `c`, if any. */
export function previousCard(cards: Card[], c: Card): Card | undefined {
  const key = cardKey(c);
  const i = cards.findIndex((x) => x.id === c.id);
  for (let j = (i < 0 ? cards.length : i) - 1; j >= 0; j--) if (cardKey(cards[j]) === key) return cards[j];
  return undefined;
}

/** Keep the newest results per request, plus every pinned one, and a total cap. */
export function pruneCards(cards: Card[]): Card[] {
  const seen = new Map<string, number>();
  const keep: Card[] = [];
  for (let i = cards.length - 1; i >= 0; i--) {
    const c = cards[i];
    const key = cardKey(c);
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    if (c.pinned || n <= API_LIMITS.perRequest) keep.push(c);
  }
  keep.reverse();
  // Over the total cap: drop the oldest unpinned ones first.
  let over = keep.length - API_LIMITS.cards;
  return over <= 0 ? keep : keep.filter((c) => c.pinned || over-- <= 0);
}

export interface DiffLine {
  kind: "same" | "add" | "del";
  text: string;
}

/** Line diff of two texts (longest common subsequence; fine for response-sized text). */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  if (a.length * b.length > 4_000_000) {
    // Too large for the table: fall back to a simple set comparison.
    const sa = new Set(a);
    const sb = new Set(b);
    return [...a.filter((l) => !sb.has(l)).map((text) => ({ kind: "del" as const, text })), ...b.map((text) => ({ kind: sa.has(text) ? ("same" as const) : ("add" as const), text }))];
  }
  const w = b.length + 1;
  const t = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i] });
      i++;
      j++;
    } else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) out.push({ kind: "del", text: a[i++] });
    else out.push({ kind: "add", text: b[j++] });
  }
  while (i < a.length) out.push({ kind: "del", text: a[i++] });
  while (j < b.length) out.push({ kind: "add", text: b[j++] });
  return out;
}

/** A variable name for a value clicked in a response, from the JSON key it sits under. */
export function varNameFor(key: string | undefined): string {
  const k = (key ?? "value").replace(/[^\w.-]/g, "_").replace(/^[^A-Za-z_]+/, "");
  return k || "value";
}

/** Set (or add) a variable in an environment. */
export function setVar(env: Env, name: string, value: string): Env {
  const has = env.vars.some((v) => v.k.trim() === name);
  const vars = has ? env.vars.map((v) => (v.k.trim() === name ? { ...v, v: value } : v)) : [...env.vars, { k: name, v: value }];
  return { ...env, vars };
}

// ---------- reading saved data ----------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function text(v: unknown, max: number, multiline = false): string {
  if (typeof v !== "string") return "";
  // eslint-disable-next-line no-control-regex
  const t = v.replace(multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g : /[\u0000-\u001f\u007f-\u009f]/g, " ");
  return t.slice(0, max);
}

function rows(v: unknown): KV[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, API_LIMITS.rows).flatMap((r) =>
    isObj(r) ? [{ k: text(r.k, API_LIMITS.name), v: text(r.v, API_LIMITS.value, true), on: r.on !== false }] : [],
  );
}

const CHECKS: readonly CheckKind[] = ["status", "has", "ms"];

export function sanitizeEndpoint(raw: unknown): Endpoint | null {
  if (!isObj(raw) || typeof raw.id !== "string" || !raw.id) return null;
  const method = typeof raw.method === "string" && isMethod(raw.method) ? (raw.method.toUpperCase() as Method) : "GET";
  return {
    id: raw.id.slice(0, 100),
    name: text(raw.name, API_LIMITS.name).trim() || "Untitled",
    group: text(raw.group, API_LIMITS.name).trim() || "General",
    method,
    url: text(raw.url, API_LIMITS.url),
    notes: text(raw.notes, API_LIMITS.notes, true),
    params: rows(raw.params),
    headers: rows(raw.headers),
    body: text(raw.body, API_LIMITS.body, true),
    checks: Array.isArray(raw.checks)
      ? raw.checks.slice(0, API_LIMITS.checks).flatMap((c) => (isObj(c) && CHECKS.includes(c.t as CheckKind) ? [{ t: c.t as CheckKind, v: text(c.v, 500) }] : []))
      : [],
  };
}

function sanitizeEnv(raw: unknown): Env | null {
  if (!isObj(raw) || typeof raw.id !== "string" || !raw.id) return null;
  const vars = Array.isArray(raw.vars)
    ? raw.vars.slice(0, API_LIMITS.vars).flatMap((v) => (isObj(v) && typeof v.k === "string" ? [{ k: text(v.k, API_LIMITS.name), v: text(v.v, API_LIMITS.value, true) }] : []))
    : [];
  // Blank names and rows are kept: the editor needs them while someone is still typing.
  return { id: raw.id.slice(0, 100), name: text(raw.name, API_LIMITS.name), vars };
}

function sanitizeCard(raw: unknown): Card | null {
  if (!isObj(raw) || typeof raw.id !== "string") return null;
  const ep = sanitizeEndpoint(raw.ep);
  if (!ep) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
  const headers: [string, string][] = Array.isArray(raw.headers)
    ? raw.headers.slice(0, API_LIMITS.rows).flatMap((h) => (Array.isArray(h) && typeof h[0] === "string" && typeof h[1] === "string" ? [[text(h[0], 200), text(h[1], API_LIMITS.value)] as [string, string]] : []))
    : [];
  const status = typeof raw.status === "number" && raw.status >= 100 && raw.status <= 599 ? Math.floor(raw.status) : undefined;
  return {
    id: raw.id.slice(0, 100),
    at: num(raw.at),
    ep,
    url: text(raw.url, API_LIMITS.url),
    sent: text(raw.sent, API_LIMITS.body, true),
    env: text(raw.env, API_LIMITS.name),
    status,
    statusText: raw.statusText ? text(raw.statusText, 100) : undefined,
    ms: num(raw.ms),
    size: num(raw.size),
    headers,
    body: text(raw.body, API_LIMITS.body, true),
    binary: raw.binary === true ? true : undefined,
    truncated: raw.truncated === true ? true : undefined,
    error: raw.error ? text(raw.error, 1000) : undefined,
    pinned: raw.pinned === true ? true : undefined,
    checks: Array.isArray(raw.checks)
      ? raw.checks.slice(0, API_LIMITS.checks).flatMap((c) => (isObj(c) && typeof c.label === "string" ? [{ ok: c.ok === true, label: text(c.label, 200) }] : []))
      : [],
  };
}

/** Validate an API pane read from disk. Returns undefined when it is not usable. */
export function sanitizeApi(raw: unknown): ApiPane | undefined {
  if (!isObj(raw)) return undefined;
  const seen = new Set<string>();
  const unique = <T extends { id: string }>(x: T | null): x is T => !!x && !seen.has(x.id) && !!seen.add(x.id);
  const endpoints = (Array.isArray(raw.endpoints) ? raw.endpoints : []).slice(0, API_LIMITS.endpoints).map(sanitizeEndpoint).filter(unique);
  const envs = (Array.isArray(raw.envs) ? raw.envs : []).slice(0, API_LIMITS.envs).map(sanitizeEnv).filter(unique);
  if (envs.length === 0) envs.push(newEnv());
  const cards = pruneCards((Array.isArray(raw.cards) ? raw.cards : []).slice(0, API_LIMITS.cards * 2).map(sanitizeCard).filter((c): c is Card => !!c));
  const selected = endpoints.some((e) => e.id === raw.selected) ? (raw.selected as string) : undefined;
  return { endpoints, envs, env: envs.some((e) => e.id === raw.env) ? (raw.env as string) : envs[0].id, selected, cards };
}

// ---------- showing a JSON answer ----------

export interface JsonLine {
  indent: string;
  /** The key on this line, if any (without quotes). */
  key?: string;
  /** Text before the value, such as `"name": `. */
  head: string;
  /** The value token when this line holds one (string, number, true, false, null). */
  value?: string;
  kind?: "string" | "number" | "bool" | "null";
  /** Whatever follows the value, such as a comma, or the whole line when it has no value. */
  tail: string;
}

const LINE = /^(\s*)(?:("(?:[^"\\]|\\.)*")\s*:\s*)?("(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)(,?)$/;

/** Split a pretty-printed JSON text into lines, marking the values that can be clicked. */
export function jsonLines(pretty: string): JsonLine[] {
  return pretty.split("\n").map((raw): JsonLine => {
    const m = raw.match(LINE);
    if (!m) {
      const k = raw.match(/^(\s*)("(?:[^"\\]|\\.)*")\s*:\s*(.*)$/);
      return k ? { indent: k[1], key: k[2].slice(1, -1), head: raw.slice(k[1].length, raw.length - k[3].length), tail: k[3] } : { indent: raw.match(/^\s*/)![0], head: "", tail: raw.trimStart() };
    }
    const [, indent, key, value, comma] = m;
    const kind = value[0] === '"' ? "string" : value === "true" || value === "false" ? "bool" : value === "null" ? "null" : "number";
    return { indent, key: key?.slice(1, -1), head: key ? `${key}: ` : "", value, kind, tail: comma };
  });
}

/** The plain value of a clicked token: strings are unquoted. */
export function jsonValueText(value: string): string {
  if (value[0] !== '"') return value;
  try {
    return String(JSON.parse(value));
  } catch {
    return value.slice(1, -1);
  }
}

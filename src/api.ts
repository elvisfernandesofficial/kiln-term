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
  /** Who this endpoint is sent as: the tab's current identity, nobody, or one identity always. */
  auth: "inherit" | "none" | string;
  /** Came from the linked OpenAPI file: its name, address, docs and parameters follow the file. */
  from?: "spec";
  /** The user's own notes on a spec endpoint (kept when the file is read again). */
  mine?: string;
}

/** A read-only link to an OpenAPI file on disk. */
export interface SpecLink {
  path: string;
  name: string;
  /** Modification time last read, so the file is only parsed again after a change. */
  mtime?: number;
}

export interface EnvVar {
  /** Names this variable's secret in the keychain. */
  id: string;
  k: string;
  /** Empty for a secret variable: its value is in the OS keychain, never in saved files. */
  v: string;
  secret?: boolean;
}

export type AuthKind = "none" | "bearer" | "basic" | "apikey";

/** Someone you can call the API as. The token, password or key itself is in the keychain. */
export interface Identity {
  id: string;
  name: string;
  kind: AuthKind;
  /** Basic auth user name (not secret). */
  user?: string;
  /** API key name, such as X-API-Key. */
  keyName?: string;
  keyIn?: "header" | "query";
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
  /** Name of the identity it was sent as, if any. */
  who?: string;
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
  identities: Identity[];
  /** Id of the identity in use ("as"). */
  identity: string;
  cards: Card[];
  /**
   * Set on a copy of a tab or workspace: keychain name of each secret here -> the original's.
   * The first time the copy is shown it copies those secrets, so deleting one side never touches the other.
   */
  inherit?: Record<string, string>;
  /** The linked OpenAPI file, if any. */
  spec?: SpecLink;
  /** A spec file the user said "no thanks" to, so it is not offered again. */
  skip?: string;
}

let counter = 0;
export const apiId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function newEndpoint(over: Partial<Endpoint> = {}): Endpoint {
  return { id: apiId(), name: "New endpoint", group: "General", method: "GET", url: "{{baseUrl}}/", notes: "", params: [], headers: [], body: "", checks: [], auth: "inherit", ...over };
}

export const newVar = (k = "", v = "", secret = false): EnvVar => ({ id: apiId(), k, v, ...(secret ? { secret: true } : {}) });

export function newEnv(name = "local", baseUrl = "http://localhost:3000"): Env {
  return { id: apiId(), name, vars: [newVar("baseUrl", baseUrl)] };
}

export function newIdentity(name = "No auth", kind: AuthKind = "none"): Identity {
  return { id: apiId(), name, kind };
}

export function newApiPane(): ApiPane {
  const env = newEnv();
  const who = newIdentity();
  return { endpoints: [], envs: [env], env: env.id, identities: [who], identity: who.id, cards: [] };
}

/** Keychain names. */
export const identitySecret = (id: string): string => `identity:${id}`;
export const varSecret = (id: string): string => `var:${id}`;

/** The identity an endpoint is sent as, or undefined for none. */
export function identityFor(ep: Pick<Endpoint, "auth">, api: Pick<ApiPane, "identities" | "identity">): Identity | undefined {
  if (ep.auth === "none") return undefined;
  const id = ep.auth === "inherit" ? api.identity : ep.auth;
  const who = api.identities.find((i) => i.id === id) ?? (ep.auth === "inherit" ? undefined : api.identities.find((i) => i.id === api.identity));
  return who && who.kind !== "none" ? who : undefined;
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

/** What an identity adds to a request. */
export interface AuthParts {
  headers: [string, string][];
  query: [string, string][];
}

const utf8Base64 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

/** The headers or query value an identity sends, given its secret (token, password or key). */
export function authParts(who: Identity, secret: string): AuthParts {
  const none: AuthParts = { headers: [], query: [] };
  switch (who.kind) {
    case "bearer":
      return { ...none, headers: [["Authorization", `Bearer ${secret}`]] };
    case "basic":
      return { ...none, headers: [["Authorization", `Basic ${utf8Base64(`${who.user ?? ""}:${secret}`)}`]] };
    case "apikey":
      return who.keyIn === "query" ? { ...none, query: [[who.keyName || "api_key", secret]] } : { ...none, headers: [[who.keyName || "X-API-Key", secret]] };
    default:
      return none;
  }
}

/** An environment with its secret variables filled from `values` (by variable id); ones with no value are left out so they count as missing. */
export function withSecrets(env: Env | undefined, values: ReadonlyMap<string, string>): Env | undefined {
  if (!env) return env;
  return { ...env, vars: env.vars.flatMap((v) => (!v.secret ? [v] : values.get(v.id) ? [{ ...v, v: values.get(v.id) as string }] : [])) };
}

/** An environment where every secret variable shows `shown` instead of its value, for cards and copied curl. */
export function maskSecrets(env: Env | undefined, shown: string): Env | undefined {
  return env && { ...env, vars: env.vars.map((v) => (v.secret ? { ...v, v: shown } : v)) };
}

/** Replace every occurrence of a secret value in a text. Very short secrets are left alone so ordinary text is not mangled. */
export function redact(text: string, secrets: readonly string[], shown = "••••"): string {
  let out = text;
  for (const secret of secrets) {
    if (secret.length < 4) continue;
    for (const form of new Set([secret, encodeURIComponent(secret)])) out = out.split(form).join(shown);
  }
  return out;
}

/** Turn an endpoint and an environment into what is sent. `auth` is added unless the endpoint already sets that header. */
export function prepare(ep: Endpoint, env: Env | undefined, auth?: AuthParts): Prepared {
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
  const authQuery = (auth?.query ?? []).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  const both = [query, authQuery].filter(Boolean).join("&");
  if (both) url += (url.includes("?") ? "&" : "?") + both;
  const headers: [string, string][] = enabled(ep.headers).map((h) => [use(h.k.trim()), use(h.v)]);
  for (const [k, v] of auth?.headers ?? []) if (!hasHeader(headers, k)) headers.push([k, v]);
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
  const vars = has ? env.vars.map((v) => (v.k.trim() === name ? { ...v, v: value } : v)) : [...env.vars, newVar(name, value)];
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
    auth: raw.auth === "none" ? "none" : typeof raw.auth === "string" && ID_OK.test(raw.auth) && raw.auth !== "inherit" ? raw.auth : "inherit",
    ...(raw.from === "spec" ? { from: "spec" as const } : {}),
    ...(typeof raw.mine === "string" && raw.mine ? { mine: text(raw.mine, API_LIMITS.notes, true) } : {}),
  };
}

/** Ids that name keychain entries must be plain, so anything else is replaced. */
const ID_OK = /^[A-Za-z0-9_-]{1,100}$/;
const safeId = (v: unknown): string => (typeof v === "string" && ID_OK.test(v) ? v : apiId());
const KINDS: readonly AuthKind[] = ["none", "bearer", "basic", "apikey"];

function sanitizeIdentity(raw: unknown): Identity | null {
  if (!isObj(raw)) return null;
  const kind = KINDS.includes(raw.kind as AuthKind) ? (raw.kind as AuthKind) : "none";
  const who: Identity = { id: safeId(raw.id), name: text(raw.name, API_LIMITS.name), kind };
  const user = text(raw.user, API_LIMITS.name).trim();
  if (user && kind === "basic") who.user = user;
  const keyName = text(raw.keyName, API_LIMITS.name).trim();
  if (kind === "apikey") {
    if (keyName) who.keyName = keyName;
    who.keyIn = raw.keyIn === "query" ? "query" : "header";
  }
  return who;
}

function sanitizeEnv(raw: unknown): Env | null {
  if (!isObj(raw) || typeof raw.id !== "string" || !raw.id) return null;
  const vars = Array.isArray(raw.vars)
    ? raw.vars.slice(0, API_LIMITS.vars).flatMap((v): EnvVar[] => {
        if (!isObj(v) || typeof v.k !== "string") return [];
        // A secret variable never carries its value in a file, whatever the file says.
        const secret = v.secret === true;
        return [{ id: safeId(v.id), k: text(v.k, API_LIMITS.name), v: secret ? "" : text(v.v, API_LIMITS.value, true), ...(secret ? { secret: true } : {}) }];
      })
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
    who: raw.who ? text(raw.who, API_LIMITS.name) : undefined,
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
  const taken = new Set<string>();
  const identities = (Array.isArray(raw.identities) ? raw.identities : []).slice(0, API_LIMITS.envs).map(sanitizeIdentity).filter((i): i is Identity => !!i && !taken.has(i.id) && !!taken.add(i.id));
  if (identities.length === 0) identities.push(newIdentity());
  const cards = pruneCards((Array.isArray(raw.cards) ? raw.cards : []).slice(0, API_LIMITS.cards * 2).map(sanitizeCard).filter((c): c is Card => !!c));
  const selected = endpoints.some((e) => e.id === raw.selected) ? (raw.selected as string) : undefined;
  const inherit = sanitizeInherit(raw.inherit);
  const spec = isObj(raw.spec) && typeof raw.spec.path === "string" && raw.spec.path && raw.spec.path.length <= 1000
    ? { path: raw.spec.path, name: text(raw.spec.name, 200), ...(typeof raw.spec.mtime === "number" && Number.isFinite(raw.spec.mtime) ? { mtime: raw.spec.mtime } : {}) }
    : undefined;
  const skip = typeof raw.skip === "string" && raw.skip.length <= 1000 ? raw.skip : undefined;
  return {
    endpoints,
    envs,
    env: envs.some((e) => e.id === raw.env) ? (raw.env as string) : envs[0].id,
    selected,
    identities,
    identity: identities.some((i) => i.id === raw.identity) ? (raw.identity as string) : identities[0].id,
    cards,
    ...(inherit ? { inherit } : {}),
    ...(spec ? { spec } : {}),
    ...(skip ? { skip } : {}),
  };
}

const KEY_OK = /^(identity|var):[A-Za-z0-9_-]{1,100}$/;

function sanitizeInherit(raw: unknown): Record<string, string> | undefined {
  if (!isObj(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [to, from] of Object.entries(raw).slice(0, 2 * API_LIMITS.vars)) if (KEY_OK.test(to) && typeof from === "string" && KEY_OK.test(from)) out[to] = from;
  return Object.keys(out).length ? out : undefined;
}

// ---------- copies and export ----------

/**
 * A copy of a pane's data with new ids everywhere (endpoints, environments, variables, identities),
 * references kept in step. With `keepSecrets`, records which keychain entries to copy from the original.
 */
export function remapApi(api: ApiPane, keepSecrets: boolean): ApiPane {
  const ids = new Map<string, string>();
  const fresh = (old: string): string => {
    const id = apiId();
    ids.set(old, id);
    return id;
  };
  const inherit: Record<string, string> = {};
  const identities = api.identities.map((i) => {
    const id = fresh(i.id);
    if (keepSecrets && i.kind !== "none") inherit[identitySecret(id)] = identitySecret(i.id);
    return { ...i, id };
  });
  const envs = api.envs.map((e) => ({
    ...e,
    id: fresh(e.id),
    vars: e.vars.map((v) => {
      const id = fresh(v.id);
      if (keepSecrets && v.secret) inherit[varSecret(id)] = varSecret(v.id);
      return { ...v, id };
    }),
  }));
  const endpoints = api.endpoints.map((e) => ({ ...e, id: fresh(e.id), auth: e.auth === "inherit" || e.auth === "none" ? e.auth : ids.get(e.auth) ?? "inherit" }));
  const cards = api.cards.map((c) => ({ ...c, id: apiId(), ep: { ...c.ep, id: isQuick(c.ep) ? c.ep.id : ids.get(c.ep.id) ?? c.ep.id, auth: c.ep.auth === "inherit" || c.ep.auth === "none" ? c.ep.auth : ids.get(c.ep.auth) ?? "inherit" } }));
  return {
    endpoints,
    envs,
    env: ids.get(api.env) ?? envs[0].id,
    selected: api.selected ? ids.get(api.selected) : undefined,
    identities,
    identity: ids.get(api.identity) ?? identities[0].id,
    cards,
    ...(keepSecrets && Object.keys(inherit).length ? { inherit } : {}),
    // A copy of the tab keeps its link; a file from someone else never brings one.
    ...(keepSecrets && api.spec ? { spec: api.spec } : {}),
    ...(keepSecrets && api.skip ? { skip: api.skip } : {}),
  };
}

/** Names whose values are credentials, so they are left out of exported files. */
const SENSITIVE_NAME = /^(authorization|proxy-authorization|cookie|set-cookie)$|token|secret|passw|api[-_]?key|apikey|^auth$|credential|session[-_]?id/i;
export const isSensitiveName = (name: string): boolean => SENSITIVE_NAME.test(name.trim());

/** A value that only points at a variable, such as {{token}}, is safe to export. */
const isReference = (v: string): boolean => /^\s*(Bearer\s+|Basic\s+)?\{\{\s*[\w.-]+\s*\}\}\s*$/i.test(v);

const scrubRows = (rows: KV[]): KV[] => rows.map((r) => (isSensitiveName(r.k) && r.v && !isReference(r.v) ? { ...r, v: "" } : r));

/**
 * The part of an API pane that is safe to put in an export file: no results, no keychain secrets (they
 * were never in the data), and the values of credential-like headers and parameters blanked.
 */
export function exportApi(api: ApiPane): ApiPane {
  return {
    // The link to a file on this computer stays here; its endpoints travel as plain ones.
    endpoints: api.endpoints.map(({ from: _from, ...e }) => ({ ...e, params: scrubRows(e.params), headers: scrubRows(e.headers) })),
    envs: api.envs.map((e) => ({ ...e, vars: e.vars.map((v) => (v.secret || (isSensitiveName(v.k) && v.v) ? { ...v, v: "", secret: true } : v)) })),
    env: api.env,
    selected: api.selected,
    identities: api.identities,
    identity: api.identity,
    cards: [],
  };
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

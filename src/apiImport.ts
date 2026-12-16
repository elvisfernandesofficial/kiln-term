/**
 * Importing requests from other tools: OpenAPI (json/yaml), Postman collections and
 * environments, and pasted curl commands. Pure functions: nothing here touches the
 * network, the disk or the keychain. Imported text is only ever read as data.
 */
import YAML from "yaml";
import {
  API_LIMITS, METHODS, newEndpoint, newEnv, newIdentity, newVar, parseCurl,
  type Endpoint, type Env, type Identity, type KV, type Method,
} from "./api";

/** Largest spec Kiln will read (also enforced where the file is read). */
export const SPEC_MAX_BYTES = 2_000_000;

export interface Imported {
  kind: "openapi" | "postman" | "postman-env" | "curl";
  title: string;
  endpoints: Endpoint[];
  envs: Env[];
  identities: Identity[];
  /** Things that were left out, in plain words. */
  notes: string[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max = API_LIMITS.name): string => (typeof v === "string" ? v.slice(0, max) : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const empty = (kind: Imported["kind"], title: string): Imported => ({ kind, title, endpoints: [], envs: [], identities: [], notes: [] });

/** Parse json or yaml text into data. Returns undefined when it is neither. */
export function parseDoc(text: string): unknown {
  if (text.length > SPEC_MAX_BYTES) return undefined;
  const t = text.trim();
  if (!t) return undefined;
  try {
    return JSON.parse(t);
  } catch {
    // not json
  }
  try {
    return YAML.parse(t, { maxAliasCount: 50 });
  } catch {
    return undefined;
  }
}

// ---------- OpenAPI ----------

/** Resolve a local "#/a/b" reference. Anything else (files, URLs) is never followed. */
function deref(root: Obj, node: unknown, seen: string[] = []): unknown {
  if (!isObj(node) || typeof node.$ref !== "string") return node;
  const ref = node.$ref;
  if (!ref.startsWith("#/") || seen.includes(ref) || seen.length > 8) return undefined;
  let cur: unknown = root;
  for (const part of ref.slice(2).split("/")) {
    if (!isObj(cur)) return undefined;
    cur = cur[part.replace(/~1/g, "/").replace(/~0/g, "~")];
  }
  return deref(root, cur, [...seen, ref]);
}

/** A small example value for a schema, so a body starts out useful. Depth and size are capped. */
function sample(root: Obj, schema: unknown, depth = 0): unknown {
  const s = deref(root, schema);
  if (!isObj(s) || depth > 4) return null;
  if (s.example !== undefined) return s.example;
  if (s.default !== undefined) return s.default;
  if (Array.isArray(s.enum) && s.enum.length) return s.enum[0];
  const all = arr(s.allOf);
  if (all.length) return Object.assign({}, ...all.map((p) => { const v = sample(root, p, depth + 1); return isObj(v) ? v : {}; }));
  const one = arr(s.oneOf)[0] ?? arr(s.anyOf)[0];
  if (one) return sample(root, one, depth + 1);
  switch (s.type) {
    case "string":
      return s.format === "date-time" ? "2024-01-01T00:00:00Z" : s.format === "date" ? "2024-01-01" : "string";
    case "integer":
    case "number":
      return 0;
    case "boolean":
      return false;
    case "array":
      return [sample(root, s.items, depth + 1)];
    default: {
      if (!isObj(s.properties)) return s.type === "object" ? {} : null;
      const out: Obj = {};
      for (const [k, v] of Object.entries(s.properties).slice(0, 30)) out[k] = sample(root, v, depth + 1);
      return out;
    }
  }
}

function serverEnvs(doc: Obj, notes: string[]): Env[] {
  const out: Env[] = [];
  if (typeof doc.swagger === "string") {
    const host = str(doc.host, 300);
    if (host) {
      const scheme = arr(doc.schemes).find((x) => x === "https") ?? arr(doc.schemes)[0] ?? "https";
      out.push(newEnv(host, `${String(scheme)}://${host}${str(doc.basePath, 300) === "/" ? "" : str(doc.basePath, 300)}`));
    }
    return out;
  }
  for (const s of arr(doc.servers).slice(0, 10)) {
    if (!isObj(s) || typeof s.url !== "string") continue;
    let url = s.url;
    // Fill {variables} with their defaults.
    if (isObj(s.variables)) {
      for (const [k, v] of Object.entries(s.variables)) if (isObj(v) && v.default !== undefined) url = url.split(`{${k}}`).join(String(v.default));
    }
    if (!/^https?:\/\//i.test(url)) {
      if (url.startsWith("/")) notes.push(`Server "${url}" is relative, so it was skipped. Add a baseUrl in Environments.`);
      continue;
    }
    const name = str(s.description, 60) || url.replace(/^https?:\/\//, "").split("/")[0];
    out.push(newEnv(name, url.replace(/\/$/, "")));
  }
  return out;
}

function securityIdentities(doc: Obj, notes: string[]): Identity[] {
  const comps = isObj(doc.components) ? doc.components : {};
  const schemes = isObj(comps.securitySchemes) ? comps.securitySchemes : isObj(doc.securityDefinitions) ? doc.securityDefinitions : {};
  const out: Identity[] = [];
  for (const [key, raw] of Object.entries(schemes).slice(0, 10)) {
    const s = deref(doc, raw);
    if (!isObj(s)) continue;
    const name = key.slice(0, 60);
    if (s.type === "http" && String(s.scheme).toLowerCase() === "bearer") out.push(newIdentity(name, "bearer"));
    else if ((s.type === "http" && String(s.scheme).toLowerCase() === "basic") || s.type === "basic") out.push(newIdentity(name, "basic"));
    else if (s.type === "apiKey" && (s.in === "header" || s.in === "query") && typeof s.name === "string") {
      out.push({ ...newIdentity(name, "apikey"), keyName: s.name.slice(0, 100), keyIn: s.in });
    } else notes.push(`Sign-in "${key}" (${str(s.type, 20) || "unknown"}) is not supported yet, so it was skipped.`);
  }
  return out;
}

export function parseOpenApi(doc: unknown): Imported | null {
  if (!isObj(doc) || !(typeof doc.openapi === "string" || typeof doc.swagger === "string") || !isObj(doc.paths)) return null;
  const info = isObj(doc.info) ? doc.info : {};
  const out = empty("openapi", str(info.title) || "OpenAPI");
  out.envs = serverEnvs(doc, out.notes);
  out.identities = securityIdentities(doc, out.notes);
  let skipped = 0;
  for (const [path, rawItem] of Object.entries(doc.paths)) {
    const item = deref(doc, rawItem);
    if (!isObj(item)) continue;
    for (const m of METHODS) {
      const op = deref(doc, item[m.toLowerCase()]);
      if (!isObj(op)) continue;
      if (out.endpoints.length >= API_LIMITS.endpoints) {
        skipped++;
        continue;
      }
      const params = [...arr(item.parameters), ...arr(op.parameters)].map((p) => deref(doc, p)).filter(isObj);
      const query: KV[] = [];
      const headers: KV[] = [];
      const docs: string[] = [];
      for (const p of params.slice(0, API_LIMITS.rows)) {
        const name = str(p.name, 100);
        if (!name) continue;
        const ex = p.example ?? (isObj(p.schema) ? sample(doc, p.schema) : undefined);
        const val = ex === undefined || ex === null || isObj(ex) ? "" : String(ex).slice(0, 200);
        if (p.in === "query") query.push({ k: name, v: val, on: p.required === true });
        else if (p.in === "header" && !/^(authorization|content-type|accept)$/i.test(name)) headers.push({ k: name, v: val, on: p.required === true });
        if (p.in === "path" || p.in === "query" || p.in === "header") {
          const d = str(p.description, 300);
          docs.push(`${name} (${String(p.in)}${p.required ? ", required" : ""})${d ? ": " + d : ""}`);
        }
      }
      let body = "";
      const rb = deref(doc, op.requestBody);
      if (isObj(rb) && isObj(rb.content)) {
        const json = Object.entries(rb.content).find(([k]) => /json/i.test(k));
        if (json && isObj(json[1])) {
          const ex = json[1].example ?? (isObj(json[1].examples) ? Object.values(json[1].examples).map((e) => (isObj(deref(doc, e)) ? (deref(doc, e) as Obj).value : undefined))[0] : undefined) ?? sample(doc, json[1].schema);
          if (ex !== undefined && ex !== null) body = JSON.stringify(ex, null, 2).slice(0, API_LIMITS.body);
          headers.push({ k: "Content-Type", v: json[0], on: true });
        }
      } else {
        // Swagger 2 body parameter
        const bp = params.find((p) => p.in === "body");
        if (bp) {
          const ex = sample(doc, bp.schema);
          if (ex !== undefined && ex !== null) body = JSON.stringify(ex, null, 2).slice(0, API_LIMITS.body);
          headers.push({ k: "Content-Type", v: "application/json", on: true });
        }
      }
      const noAuth = Array.isArray(op.security) && op.security.length === 0;
      const summary = str(op.summary) || str(op.operationId) || `${m} ${path}`;
      const desc = str(op.description, 3000);
      const notes = [desc || (docs.length ? "" : str(op.summary, 300)), docs.length ? "Parameters\n" + docs.join("\n") : ""].filter(Boolean);
      out.endpoints.push(
        newEndpoint({
          name: summary,
          group: str(arr(op.tags)[0], 60) || "Other",
          method: m,
          url: ("{{baseUrl}}" + path.replace(/\{([^}]+)\}/g, "{{$1}}")).slice(0, API_LIMITS.url),
          notes: [...new Set(notes)].join("\n\n").slice(0, API_LIMITS.notes),
          params: query,
          headers: headers.slice(0, API_LIMITS.rows),
          body,
          auth: noAuth ? "none" : "inherit",
        }),
      );
    }
  }
  if (skipped) out.notes.push(`Only the first ${API_LIMITS.endpoints} endpoints were imported; ${skipped} more were left out.`);
  if (!out.endpoints.length) return null;
  return out;
}

// ---------- Postman ----------

const pmText = (v: unknown, max = API_LIMITS.value): string => (typeof v === "string" ? v.slice(0, max) : typeof v === "number" ? String(v) : "");
/** Postman writes {{var}} the same way Kiln does. */
function pmUrl(u: unknown): string {
  if (typeof u === "string") return u;
  if (isObj(u)) {
    if (typeof u.raw === "string") return u.raw.split("?")[0];
    const host = arr(u.host).join(".");
    return `${u.protocol ? u.protocol + "://" : ""}${host}${u.port ? ":" + u.port : ""}/${arr(u.path).join("/")}`;
  }
  return "";
}

function pmItems(items: unknown, group: string, out: Imported, depth = 0): void {
  if (depth > 6) return;
  for (const it of arr(items)) {
    if (!isObj(it)) continue;
    if (Array.isArray(it.item)) {
      pmItems(it.item, group ? `${group} / ${str(it.name, 40)}` : str(it.name, 60), out, depth + 1);
      continue;
    }
    const r = it.request;
    if (!isObj(r)) continue;
    if (out.endpoints.length >= API_LIMITS.endpoints) {
      if (!out.notes.some((n) => n.startsWith("Only the first"))) out.notes.push(`Only the first ${API_LIMITS.endpoints} endpoints were imported.`);
      return;
    }
    const method = pmText(r.method, 10).toUpperCase() as Method;
    if (!(METHODS as readonly string[]).includes(method)) continue;
    const query: KV[] = isObj(r.url) ? arr(r.url.query).filter(isObj).map((q) => ({ k: pmText(q.key, 100), v: pmText(q.value, 500), on: q.disabled !== true })) : [];
    const headers: KV[] = arr(r.header).filter(isObj).map((h) => ({ k: pmText(h.key, 100), v: pmText(h.value, 500), on: h.disabled !== true }));
    let body = "";
    if (isObj(r.body) && r.body.mode === "raw") body = pmText(r.body.raw, API_LIMITS.body);
    else if (isObj(r.body) && r.body.mode && r.body.mode !== "raw") out.notes.push(`"${str(it.name, 40)}" has a ${String(r.body.mode)} body, which is not supported yet. The body was left empty.`);
    const desc = isObj(r.description) ? pmText(r.description.content, API_LIMITS.notes) : pmText(r.description, API_LIMITS.notes);
    out.endpoints.push(
      newEndpoint({
        name: str(it.name) || `${method} ${pmUrl(r.url)}`,
        group: group || "Requests",
        method,
        url: pmUrl(r.url).slice(0, API_LIMITS.url),
        notes: desc,
        params: query.filter((q) => q.k).slice(0, API_LIMITS.rows),
        headers: headers.filter((h) => h.k).slice(0, API_LIMITS.rows),
        body,
      }),
    );
  }
}

/** Variables in a Postman file that look like secrets come in empty and locked. */
const SECRETISH = /token|secret|passw|api[-_]?key|apikey|credential/i;

export function parsePostman(doc: unknown): Imported | null {
  if (!isObj(doc)) return null;
  // A Postman environment file
  if (Array.isArray(doc.values) && (typeof doc._postman_variable_scope === "string" || typeof doc.name === "string")) {
    const out = empty("postman-env", str(doc.name) || "Postman environment");
    const env = newEnv(str(doc.name) || "imported", "");
    env.vars = arr(doc.values).filter(isObj).filter((v) => typeof v.key === "string" && v.key).slice(0, API_LIMITS.vars).map((v) => {
      const secret = v.type === "secret" || SECRETISH.test(String(v.key));
      return newVar(pmText(v.key, 100), secret ? "" : pmText(v.value), secret);
    });
    if (env.vars.some((v) => v.secret)) out.notes.push("Variables that look like secrets came in empty and locked. Type their values again in Environments.");
    out.envs = [env];
    return out;
  }
  if (!isObj(doc.info) || !Array.isArray(doc.item)) return null;
  const schema = str(doc.info.schema, 200);
  if (schema && !/collection\/v2\.[01]/.test(schema)) return null;
  const out = empty("postman", str(doc.info.name) || "Postman collection");
  pmItems(doc.item, "", out);
  const vars = arr(doc.variable).filter(isObj).filter((v) => typeof v.key === "string" && v.key);
  if (vars.length) {
    const env = newEnv(out.title.slice(0, 60), "");
    env.vars = vars.slice(0, API_LIMITS.vars).map((v) => newVar(pmText(v.key, 100), pmText(v.value)));
    out.envs.push(env);
  }
  const a = isObj(doc.auth) ? doc.auth : null;
  if (a && (a.type === "bearer" || a.type === "basic")) out.identities.push(newIdentity(a.type === "bearer" ? "Bearer" : "Basic", a.type));
  if (!out.endpoints.length) return null;
  return out;
}

// ---------- curl ----------

/** Split pasted text into commands: a new "curl" starts a new one; trailing backslashes join lines. */
export function parseCurls(text: string): Imported | null {
  const joined = text.replace(/\\\r?\n/g, " ");
  const cmds = joined.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^curl(\s|$)/.test(l));
  if (!cmds.length) return null;
  const out = empty("curl", "curl commands");
  for (const c of cmds.slice(0, API_LIMITS.endpoints)) {
    const p = parseCurl(c);
    if (!p) {
      out.notes.push(`Could not read: ${c.slice(0, 60)}`);
      continue;
    }
    const path = p.url.replace(/^https?:\/\/[^/]+/, "").split("?")[0] || "/";
    out.endpoints.push(newEndpoint({ name: `${p.method} ${path}`.slice(0, API_LIMITS.name), group: "Imported", method: p.method, url: p.url, headers: p.headers, body: p.body }));
  }
  return out.endpoints.length ? out : null;
}

/** Work out what a piece of text is and read it. Returns an error sentence when it is none of them. */
export function importText(text: string): { ok: true; data: Imported } | { ok: false; error: string } {
  if (text.length > SPEC_MAX_BYTES) return { ok: false, error: "That is too large to import (limit 2 MB)." };
  const doc = parseDoc(text);
  const hit = (doc !== undefined && (parseOpenApi(doc) ?? parsePostman(doc))) || parseCurls(text);
  if (hit) return { ok: true, data: hit };
  return { ok: false, error: "Kiln could not recognise this. It can read OpenAPI (json or yaml), Postman collections and environments, and curl commands." };
}

/** Add imported things to a tab. Endpoints with the same method + url + name are skipped (so re-importing does not double up). */
export function mergeImport<T extends { endpoints: Endpoint[]; envs: Env[]; identities: Identity[] }>(api: T, imp: Imported): T {
  const key = (e: Endpoint) => `${e.method} ${e.url} ${e.name}`;
  const have = new Set(api.endpoints.map(key));
  const fresh = imp.endpoints.filter((e) => !have.has(key(e)));
  const envNames = new Set(api.envs.map((e) => e.name));
  const idNames = new Set(api.identities.map((i) => i.name));
  return {
    ...api,
    endpoints: [...api.endpoints, ...fresh].slice(0, API_LIMITS.endpoints),
    envs: [...api.envs, ...imp.envs.filter((e) => !envNames.has(e.name))].slice(0, API_LIMITS.envs),
    identities: [...api.identities, ...imp.identities.filter((i) => !idNames.has(i.name))].slice(0, API_LIMITS.envs),
  };
}

/**
 * Bring a linked spec up to date. Endpoints that came from the file follow it (name, docs, group);
 * what the user added or changed on them (headers, body, checks, auth, "mine" notes) stays.
 * Endpoints the file no longer has are removed; the user's own endpoints are never touched.
 * Environments and identities are only ever added.
 */
export function syncSpec<T extends { endpoints: Endpoint[]; envs: Env[]; identities: Identity[] }>(api: T, imp: Imported): T {
  const key = (e: Endpoint) => `${e.method} ${e.url}`;
  const incoming = new Map(imp.endpoints.map((e) => [key(e), e]));
  const used = new Set<string>();
  const next: Endpoint[] = [];
  for (const e of api.endpoints) {
    if (e.from !== "spec") {
      next.push(e);
      continue;
    }
    const f = incoming.get(key(e));
    if (!f || used.has(key(e))) continue;
    used.add(key(e));
    next.push({ ...e, name: f.name, group: f.group, notes: f.notes });
  }
  for (const f of imp.endpoints) if (!used.has(key(f))) next.push({ ...f, from: "spec" });
  const merged = mergeImport({ ...api, endpoints: [] as Endpoint[] }, { ...imp, endpoints: [] });
  return { ...api, endpoints: next.slice(0, API_LIMITS.endpoints), envs: merged.envs, identities: merged.identities };
}

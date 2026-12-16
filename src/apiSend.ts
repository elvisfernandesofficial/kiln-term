import { invoke } from "@tauri-apps/api/core";
import {
  API_LIMITS, apiId, authParts, identityFor, identitySecret, maskSecrets, prepare, prettyBody, redact, runChecks, varSecret, withSecrets,
  type ApiPane, type AuthParts, type Card, type Endpoint, type Env, type Identity,
} from "./api";

interface HttpResponse {
  status: number;
  status_text: string;
  headers: [string, string][];
  body: string;
  size: number;
  ms: number;
  truncated: boolean;
  binary: boolean;
  final_url: string;
}

const text = (e: unknown, fallback: string): string => (typeof e === "string" ? e : e instanceof Error ? e.message : fallback);

/** The environment in use. */
export const activeEnv = (api: Pick<ApiPane, "envs" | "env">): Env => api.envs.find((e) => e.id === api.env) ?? api.envs[0];

/** Read a secret from the keychain; null when there is none. */
export const readSecret = (key: string): Promise<string | null> => invoke<string | null>("secret_get", { key });

/** What is needed to send an endpoint, with secrets read from the keychain. */
interface Secrets {
  env: Env | undefined;
  who: Identity | undefined;
  auth: AuthParts | undefined;
  /** Every secret value in play, for hiding them in what is shown. */
  values: string[];
  /** An identity that needs a secret but has none. */
  missingIdentity?: Identity;
}

async function loadSecrets(ep: Endpoint, api: ApiPane): Promise<Secrets> {
  const env = activeEnv(api);
  const found = new Map<string, string>();
  const values: string[] = [];
  for (const v of env.vars) {
    if (!v.secret) continue;
    const value = await readSecret(varSecret(v.id));
    if (value) {
      found.set(v.id, value);
      values.push(value);
    }
  }
  const who = identityFor(ep, api);
  let auth: AuthParts | undefined;
  let missingIdentity: Identity | undefined;
  if (who) {
    const secret = await readSecret(identitySecret(who.id));
    if (secret) {
      auth = authParts(who, secret);
      values.push(secret);
    } else missingIdentity = who;
  }
  return { env: withSecrets(env, found), who, auth, values, missingIdentity };
}

/** Send an endpoint as the tab's current environment and identity and return the finished card. Never throws. */
export async function runRequest(ep: Endpoint, api: ApiPane, now = Date.now()): Promise<Card> {
  const env = activeEnv(api);
  // What is shown on the card is built from a masked copy, so a secret is never stored in results.
  const shown = prepare(ep, maskSecrets(env, "••••"), identityFor(ep, api) ? { headers: [], query: [] } : undefined);
  const base: Card = {
    id: apiId(), at: now, ep, url: shown.url, sent: shown.body ?? "", env: env.name, ms: 0, size: 0, headers: [], body: "", checks: [],
  };
  let s: Secrets;
  try {
    s = await loadSecrets(ep, api);
  } catch (e) {
    return { ...base, error: `Could not read the system keychain: ${text(e, "unknown error")}` };
  }
  if (s.who) base.who = s.who.name;
  if (s.missingIdentity) return { ...base, error: `"${s.missingIdentity.name}" has no ${s.missingIdentity.kind === "basic" ? "password" : s.missingIdentity.kind === "apikey" ? "key" : "token"} saved yet. Open Auth to set it.` };
  const p = prepare(ep, s.env, s.auth);
  if (p.missing.length) {
    const names = p.missing.map((n) => `{{${n}}}`).join(", ");
    return { ...base, error: `${names} ${p.missing.length > 1 ? "are" : "is"} not set in the "${env.name}" environment. Add ${p.missing.length > 1 ? "them" : "it"} under Environments.` };
  }
  const hide = (t: string) => redact(t, s.values);
  try {
    const r = await invoke<HttpResponse>("http_send", { request: { method: p.method, url: p.url, headers: p.headers, body: p.body } });
    let body = r.binary ? "" : hide(prettyBody(r.body));
    let truncated = r.truncated;
    if (body.length > API_LIMITS.body) {
      body = body.slice(0, API_LIMITS.body);
      truncated = true;
    }
    return {
      ...base,
      url: hide(r.final_url || p.url),
      status: r.status,
      statusText: r.status_text,
      ms: r.ms,
      size: r.size,
      headers: r.headers.slice(0, API_LIMITS.rows).map(([k, v]) => [k, hide(v)] as [string, string]),
      body,
      binary: r.binary || undefined,
      truncated: truncated || undefined,
      checks: runChecks(ep.checks, { status: r.status, ms: r.ms, body: r.body }),
    };
  } catch (e) {
    return { ...base, error: hide(text(e, "The request failed.")) };
  }
}

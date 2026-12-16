import { invoke } from "@tauri-apps/api/core";
import { API_LIMITS, apiId, prepare, prettyBody, runChecks, type Card, type Endpoint, type Env } from "./api";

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

/** Send an endpoint with an environment's variables and return the finished card. Never throws. */
export async function runRequest(ep: Endpoint, env: Env | undefined, now = Date.now()): Promise<Card> {
  const p = prepare(ep, env);
  const base = { id: apiId(), at: now, ep, url: p.url, sent: p.body ?? "", env: env?.name ?? "", ms: 0, size: 0, headers: [] as [string, string][], body: "", checks: [] };
  if (p.missing.length) {
    const names = p.missing.map((n) => `{{${n}}}`).join(", ");
    return { ...base, error: `${names} ${p.missing.length > 1 ? "are" : "is"} not set in the "${env?.name ?? "?"}" environment. Add ${p.missing.length > 1 ? "them" : "it"} under Environments.` };
  }
  try {
    const r = await invoke<HttpResponse>("http_send", { request: { method: p.method, url: p.url, headers: p.headers, body: p.body } });
    let body = r.binary ? "" : prettyBody(r.body);
    let truncated = r.truncated;
    if (body.length > API_LIMITS.body) {
      body = body.slice(0, API_LIMITS.body);
      truncated = true;
    }
    return {
      ...base,
      url: r.final_url || p.url,
      status: r.status,
      statusText: r.status_text,
      ms: r.ms,
      size: r.size,
      headers: r.headers.slice(0, API_LIMITS.rows),
      body,
      binary: r.binary || undefined,
      truncated: truncated || undefined,
      checks: runChecks(ep.checks, { status: r.status, ms: r.ms, body: r.body }),
    };
  } catch (e) {
    return { ...base, error: typeof e === "string" ? e : e instanceof Error ? e.message : "The request failed." };
  }
}

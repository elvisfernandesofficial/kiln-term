import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { activeEnv, readSecret, runRequest } from "./apiSend";
import { RunIcon } from "./ApiEditor";
import { ApiAuthDialog } from "./ApiAuthDialog";
import { saveSecret } from "./ApiSecretInput";
import { ApiEditor } from "./ApiEditor";
import { ApiEnvDialog } from "./ApiEnvDialog";
import { ResultCard } from "./ApiCards";
import {
  QUICK_PREFIX, apiId, authParts, identityFor, isQuick, maskSecrets, newEndpoint, parseLine, prepare, pruneCards, setVar, toCurl, varNameFor,
  type ApiPane, type Card, type Endpoint,
} from "./api";

interface Props {
  api: ApiPane;
  onChange: (api: ApiPane) => void;
  onFocusPane: () => void;
}

const NARROW = 940;
const TINY = 640;

/** The path of an address, or the whole text when it is not a full address. */
function pathOf(url: string): string {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
}

/**
 * An API client that lives in a pane. Saved requests ("endpoints") are on the left, the open
 * endpoint is edited in the middle, and the results pile up as cards on the right. A one-line
 * bar at the bottom sends quick requests. Everything is saved with the workspace.
 */
export function ApiView({ api, onChange, onFocusPane }: Props) {
  const apiRef = useRef(api);
  apiRef.current = api;
  const commit = useCallback(
    (fn: (a: ApiPane) => ApiPane) => {
      const next = fn(apiRef.current);
      apiRef.current = next;
      onChange(next);
    },
    [onChange],
  );

  const root = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  // Wide: endpoints, editor and results side by side. Narrow: endpoints plus one of editor/results.
  // Tiny: one of the three at a time.
  const [width, setWidth] = useState(1200);
  const narrow = width < NARROW;
  const tiny = width < TINY;
  const [wanted, setView] = useState<"list" | "request" | "results">("request");
  const view = !tiny && wanted === "list" ? "request" : wanted;
  const [drafts, setDrafts] = useState<Record<string, Endpoint>>({});
  const [line, setLine] = useState("");
  const [search, setSearch] = useState("");
  const [envOpen, setEnvOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [running, setRunning] = useState(0);
  const [toast, setToast] = useState("");

  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const env = activeEnv(api);
  const identity = api.identities.find((i) => i.id === api.identity) ?? api.identities[0];

  // A copy of a tab or workspace brings over the original's secrets the first time it is shown.
  useEffect(() => {
    const todo = apiRef.current.inherit;
    if (!todo) return;
    void (async () => {
      for (const [to, from] of Object.entries(todo)) {
        try {
          const value = await readSecret(from);
          if (value) await saveSecret(to, value);
        } catch {
          // The keychain was not available: the copy just has to have its secrets entered again.
        }
      }
      commit(({ inherit: _done, ...rest }) => rest);
    })();
  }, [commit]);
  const saved = api.endpoints.find((e) => e.id === api.selected);
  const draft = saved ? drafts[saved.id] ?? saved : undefined;
  const dirty = !!saved && !!drafts[saved.id] && JSON.stringify(drafts[saved.id]) !== JSON.stringify(saved);

  const say = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((cur) => (cur === t ? "" : cur)), 2500);
  };

  const addCard = useCallback((card: Card) => commit((a) => ({ ...a, cards: pruneCards([...a.cards, card]) })), [commit]);

  // Show the newest result when one arrives (and when the results are shown again in a narrow pane).
  const shown = useRef(api.cards.length);
  useEffect(() => {
    if (api.cards.length > shown.current || view === "results") feed.current?.scrollTo({ top: feed.current.scrollHeight });
    shown.current = api.cards.length;
  }, [api.cards.length, view]);

  const send = useCallback(
    async (ep: Endpoint) => {
      setRunning((n) => n + 1);
      setView("results");
      try {
        addCard(await runRequest(ep, apiRef.current));
      } finally {
        setRunning((n) => n - 1);
      }
    },
    [addCard],
  );

  const select = (id: string) => {
    commit((a) => ({ ...a, selected: id }));
    setView("request");
  };

  const addEndpoint = (over: Partial<Endpoint> = {}) => {
    if (apiRef.current.endpoints.length >= 500) return say("That is the most endpoints one API tab keeps.");
    const ep = newEndpoint(over);
    commit((a) => ({ ...a, endpoints: [...a.endpoints, ep], selected: ep.id }));
    setView("request");
  };

  const saveDraft = () => {
    if (!saved || !draft) return;
    const next = { ...draft, name: draft.name.trim() || "Untitled", group: draft.group.trim() || "General" };
    commit((a) => ({ ...a, endpoints: a.endpoints.map((e) => (e.id === next.id ? next : e)) }));
    setDrafts(({ [next.id]: _drop, ...rest }) => rest);
  };

  const deleteEndpoint = () => {
    if (!saved) return;
    const id = saved.id;
    commit((a) => {
      const rest = a.endpoints.filter((e) => e.id !== id);
      return { ...a, endpoints: rest, selected: rest[0]?.id };
    });
    setDrafts(({ [id]: _drop, ...rest }) => rest);
  };

  const sendLine = () => {
    const p = parseLine(line);
    if (!p) return;
    setLine("");
    void send(newEndpoint({ id: QUICK_PREFIX + apiId(), name: "Quick request", group: "Quick", method: p.method, url: p.url, headers: p.headers, body: p.body }));
  };

  const editCard = (c: Card) => {
    // A saved endpoint that still exists gets the request of this result; anything else becomes a new endpoint.
    const exists = apiRef.current.endpoints.some((e) => e.id === c.ep.id);
    if (!isQuick(c.ep) && exists) {
      setDrafts((d) => ({ ...d, [c.ep.id]: c.ep }));
      select(c.ep.id);
    } else {
      addEndpoint({ ...c.ep, id: apiId(), name: isQuick(c.ep) ? `${c.ep.method} ${pathOf(c.url)}` : c.ep.name, group: isQuick(c.ep) ? "General" : c.ep.group });
    }
  };

  const curlOf = (c: Card) => {
    // Secrets are shown as <secret>, never copied out of the keychain.
    const current = apiRef.current;
    const e = current.envs.find((x) => x.name === c.env) ?? env;
    const who = identityFor(c.ep, current);
    return toCurl(prepare(c.ep, maskSecrets(e, "<secret>"), who && who.kind !== "none" ? authParts(who, "<secret>") : undefined));
  };

  const pick = (key: string | undefined, value: string) => {
    const name = varNameFor(key);
    commit((a) => ({ ...a, envs: a.envs.map((e) => (e.id === a.env ? setVar(e, name, value) : e)) }));
    say(`Saved {{${name}}} in ${env.name || "this environment"}`);
  };

  const preview = useMemo(() => (draft ? prepare(draft, env) : null), [draft, env]);
  const q = search.trim().toLowerCase();
  const groups = useMemo(() => {
    const names = [...new Set(api.endpoints.map((e) => e.group))];
    return names.map((g) => ({ g, items: api.endpoints.filter((e) => e.group === g && (!q || `${e.name} ${e.url} ${e.method}`.toLowerCase().includes(q))) })).filter((x) => x.items.length);
  }, [api.endpoints, q]);
  const extraVars = env.vars.filter((v) => v.k.trim() && v.k.trim() !== "baseUrl");

  return (
    <div className={`api${narrow ? " api-narrow" : ""}${tiny ? " api-tiny" : ""}`} ref={root} onPointerDownCapture={onFocusPane}>
      <div className="api-chips">
        <span className="api-dim">talking to</span>
        <select className="api-chip" value={env.id} aria-label="Environment" onChange={(e) => commit((a) => ({ ...a, env: e.target.value }))}>
          {api.envs.map((e) => <option key={e.id} value={e.id}>{e.name || "unnamed"}</option>)}
        </select>
        <button className="api-btn" onClick={() => setEnvOpen(true)}>Environments…</button>
        <span className="api-dim">as</span>
        <select className="api-chip" value={identity.id} aria-label="Identity" onChange={(e) => commit((a) => ({ ...a, identity: e.target.value }))}>
          {api.identities.map((i) => <option key={i.id} value={i.id}>{i.name || "unnamed"}</option>)}
        </select>
        <button className="api-btn" onClick={() => setAuthOpen(true)}>Auth…</button>
        <span className="api-sp" />
        {narrow && (
          <div className="api-switch" role="tablist">
            {tiny && <button className={view === "list" ? "on" : ""} onClick={() => setView("list")}>Endpoints</button>}
            <button className={view === "request" ? "on" : ""} onClick={() => setView("request")}>Request</button>
            <button className={view === "results" ? "on" : ""} onClick={() => setView("results")}>Results{api.cards.length ? ` (${api.cards.length})` : ""}</button>
          </div>
        )}
        <span className="api-saved" title="Endpoints, environments and pinned results are saved with this workspace">✓ saved with workspace</span>
      </div>
      <div className="api-body">
        {(!tiny || view === "list") && (
        <div className="api-list">
          <div className="api-list-head">
            <span className="api-dim">ENDPOINTS</span>
            <button className="api-btn" onClick={() => addEndpoint()}>+ New</button>
          </div>
          {api.endpoints.length > 0 && <input className="api-search" placeholder="Search" value={search} spellCheck={false} onChange={(e) => setSearch(e.target.value)} />}
          {groups.map(({ g, items }) => (
            <div key={g}>
              <div className="api-group">▾ {g}</div>
              {items.map((e) => (
                <button key={e.id} className={`api-item${e.id === api.selected ? " on" : ""}`} onClick={() => select(e.id)}>
                  <span className={`api-method m-${e.method}`}>{e.method}</span>
                  <span className="api-item-text">
                    <span className="api-item-name">{e.name}{drafts[e.id] && JSON.stringify(drafts[e.id]) !== JSON.stringify(e) ? " ●" : ""}</span>
                    <small>{e.url.replace("{{baseUrl}}", "") || "/"}</small>
                  </span>
                </button>
              ))}
            </div>
          ))}
          {api.endpoints.length === 0 && <div className="api-dim api-hint">No saved endpoints yet. Type a request in the bar below, or press New.</div>}
          {api.endpoints.length > 0 && <div className="api-dim api-hint">Click to open. Press Run to send.</div>}
        </div>
        )}
        {(!narrow || view === "request") && (
          <div className="api-ed-wrap">
            {draft && preview ? (
              <ApiEditor
                key={draft.id}
                ep={draft}
                preview={preview.url}
                missing={preview.missing}
                envName={env.name || "this environment"}
                identities={api.identities}
                activeIdentity={identity.name || "unnamed"}
                dirty={dirty}
                running={running > 0}
                onChange={(ep) => setDrafts((d) => ({ ...d, [ep.id]: ep }))}
                onRun={() => void send(draft)}
                onSave={saveDraft}
                onDelete={deleteEndpoint}
                onManageEnv={() => setEnvOpen(true)}
              />
            ) : (
              <div className="api-empty">
                <b>API client</b>
                <span>Pick an endpoint on the left, or type a request below, for example <code>GET /users</code> or a pasted <code>curl</code> command.</span>
                <button className="api-btn primary" onClick={() => addEndpoint()}>+ New endpoint</button>
              </div>
            )}
          </div>
        )}
        {(!narrow || view === "results") && (
          <div className="api-results">
            <div className="api-feed" ref={feed}>
              {api.cards.length === 0 ? (
                <div className="api-empty">No answers yet.<span>Open an endpoint and press Run, or type a line below.</span></div>
              ) : (
                <>
                  {api.cards.some((c) => !c.pinned) && (
                    <div className="api-feed-head">
                      <button className="api-link" onClick={() => commit((a) => ({ ...a, cards: a.cards.filter((c) => c.pinned) }))}>Clear unpinned results</button>
                    </div>
                  )}
                  {api.cards.map((c) => (
                    <ResultCard
                      key={c.id}
                      card={c}
                      cards={api.cards}
                      onRun={(x) => void send(x.ep)}
                      onEdit={editCard}
                      onPin={(x) => commit((a) => ({ ...a, cards: a.cards.map((k) => (k.id === x.id ? { ...k, pinned: k.pinned ? undefined : true } : k)) }))}
                      onRemove={(x) => commit((a) => ({ ...a, cards: a.cards.filter((k) => k.id !== x.id) }))}
                      onPick={pick}
                      onCurl={curlOf}
                    />
                  ))}
                </>
              )}
            </div>
            <div className="api-vars">
              {toast ? <span className="api-toast">{toast}</span> : (
                <>
                  <span className="api-dim">Values in <b>{env.name || "this environment"}</b>:</span>
                  {extraVars.map((v) => <span key={v.k} className="api-chip-static">{`{{${v.k.trim()}}}`} <small>{v.v}</small></span>)}
                  {extraVars.length === 0 && <span className="api-dim">click any value in an answer to save it as {"{{name}}"}</span>}
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="api-bar">
        <div className="api-in">
          <span className="api-dim">➤</span>
          <input
            value={line}
            placeholder={'Quick request:  GET /users    POST /users {"name":"Mira"}    or paste a curl command'}
            aria-label="Quick request"
            spellCheck={false}
            onChange={(e) => setLine(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); sendLine(); } }}
          />
          <button className="api-run" disabled={!line.trim()} onClick={sendLine} title="Send (Enter)" aria-label="Send"><RunIcon /></button>
        </div>
      </div>
      {authOpen && <ApiAuthDialog api={api} onChange={(identities, active) => commit((a) => ({ ...a, identities, identity: active }))} onClose={() => setAuthOpen(false)} />}
      {envOpen && <ApiEnvDialog envs={api.envs} active={api.env} onChange={(envs, active) => commit((a) => ({ ...a, envs, env: active }))} onClose={() => setEnvOpen(false)} />}
    </div>
  );
}

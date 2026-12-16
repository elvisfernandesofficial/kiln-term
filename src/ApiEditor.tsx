import { useState } from "react";
import { METHODS, API_LIMITS, type Check, type CheckKind, type Endpoint, type Identity, type KV, type Method } from "./api";

type Tab = "about" | "params" | "headers" | "body" | "auth" | "checks";

interface Props {
  ep: Endpoint;
  onChange: (ep: Endpoint) => void;
  /** Address with variables filled in, shown under the address bar. */
  preview: string;
  /** Variables used here that the environment does not set. */
  missing: string[];
  envName: string;
  identities: Identity[];
  /** Name of the identity the tab is currently "as". */
  activeIdentity: string;
  dirty: boolean;
  running: boolean;
  onRun: () => void;
  onSave: () => void;
  onDelete: () => void;
  onManageEnv: () => void;
}

function Rows({ rows, onChange, keyLabel = "name", valueLabel = "value" }: { rows: KV[]; onChange: (r: KV[]) => void; keyLabel?: string; valueLabel?: string }) {
  const set = (i: number, patch: Partial<KV>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <>
      {rows.map((r, i) => (
        <div className="api-kv" key={i}>
          <input type="checkbox" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} aria-label="Use this row" />
          <input value={r.k} placeholder={keyLabel} spellCheck={false} onChange={(e) => set(i, { k: e.target.value })} />
          <input value={r.v} placeholder={valueLabel} spellCheck={false} onChange={(e) => set(i, { v: e.target.value })} />
          <button className="api-x" aria-label="Remove row" onClick={() => onChange(rows.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      {rows.length < API_LIMITS.rows && <button className="api-btn" onClick={() => onChange([...rows, { k: "", v: "", on: true }])}>+ Add</button>}
    </>
  );
}

const CHECK_LABELS: Record<CheckKind, string> = { status: "Status is", has: "Body contains", ms: "Faster than (ms)" };

export function ApiEditor({ ep, onChange, preview, missing, envName, identities, activeIdentity, dirty, running, onRun, onSave, onDelete, onManageEnv }: Props) {
  const [tab, setTab] = useState<Tab>("about");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<Endpoint>) => onChange({ ...ep, ...patch });
  const count = (n: number) => (n ? <b className="api-count">{n}</b> : null);
  const tabs: [Tab, string, React.ReactNode][] = [
    ["about", "About", null],
    ["params", "Params", count(ep.params.filter((r) => r.on && r.k).length)],
    ["headers", "Headers", count(ep.headers.filter((r) => r.on && r.k).length)],
    ["body", "Body", ep.body.trim() ? <b className="api-count">•</b> : null],
    ["auth", "Auth", ep.auth !== "inherit" ? <b className="api-count">•</b> : null],
    ["checks", "Checks", count(ep.checks.length)],
  ];
  const setCheck = (i: number, patch: Partial<Check>) => set({ checks: ep.checks.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  return (
    <div className="api-ed" onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onRun(); } }}>
      <div className="api-ed-top">
        <div className="api-name">
          <input value={ep.name} aria-label="Endpoint name" placeholder="Name" onChange={(e) => set({ name: e.target.value })} />
          <button className="api-btn" disabled={!dirty} onClick={onSave}>{dirty ? "Save changes" : "Saved"}</button>
        </div>
        <div className="api-urlrow">
          <select value={ep.method} aria-label="Method" className={`m-${ep.method}`} onChange={(e) => set({ method: e.target.value as Method })}>
            {METHODS.map((m) => <option key={m}>{m}</option>)}
          </select>
          <input value={ep.url} aria-label="Address" placeholder="{{baseUrl}}/path" spellCheck={false} onChange={(e) => set({ url: e.target.value })} />
          <button className="api-run" disabled={running} onClick={onRun} title="Run (Ctrl+Enter)" aria-label="Run">{running ? <span className="api-spin" /> : <RunIcon />}</button>
        </div>
        <div className="api-preview">
          {missing.length > 0 ? (
            <span className="bad">{missing.map((n) => `{{${n}}}`).join(", ")} not set in {envName}. <button className="api-link" onClick={onManageEnv}>Set it</button></span>
          ) : (
            preview
          )}
        </div>
      </div>
      <div className="api-sub" role="tablist">
        {tabs.map(([id, label, badge]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}{badge}</button>
        ))}
      </div>
      <div className="api-pane-body">
        {tab === "about" && (
          <>
            {ep.from === "spec" ? (
              <>
                <div className="api-dim api-lbl">From the linked file (read-only)</div>
                <pre className="api-spec-docs">{ep.notes || "The file has no description for this endpoint."}</pre>
                <div className="api-dim api-lbl">My notes</div>
                <textarea value={ep.mine ?? ""} placeholder="Your own notes. These stay when the file changes." spellCheck={false} onChange={(e) => set({ mine: e.target.value })} />
              </>
            ) : (
              <>
                <div className="api-dim api-lbl">What this endpoint does</div>
                <textarea value={ep.notes} placeholder="Write notes for yourself or your team" spellCheck={false} onChange={(e) => set({ notes: e.target.value })} />
              </>
            )}
            <div className="api-row"><label>Group</label><input value={ep.group} disabled={ep.from === "spec"} spellCheck={false} onChange={(e) => set({ group: e.target.value })} /></div>
            <div className="api-row">
              {confirmDelete ? (
                <>
                  <span className="bad">Delete this endpoint?</span>
                  <button className="api-btn danger" onClick={() => { setConfirmDelete(false); onDelete(); }}>Yes, delete</button>
                  <button className="api-btn" onClick={() => setConfirmDelete(false)}>Keep</button>
                </>
              ) : (
                <button className="api-btn" onClick={() => setConfirmDelete(true)}>Delete endpoint</button>
              )}
            </div>
          </>
        )}
        {tab === "params" && (
          <>
            <Rows rows={ep.params} onChange={(params) => set({ params })} />
            <div className="api-dim api-lbl">Added to the address as ?name=value. Untick a row to leave it out.</div>
          </>
        )}
        {tab === "headers" && <Rows rows={ep.headers} onChange={(headers) => set({ headers })} />}
        {tab === "body" && (
          <>
            <textarea value={ep.body} placeholder="Raw body, for example JSON" spellCheck={false} onChange={(e) => set({ body: e.target.value })} />
            <div className="api-dim api-lbl">Use {"{{variables}}"} anywhere. JSON gets a Content-Type header for you. Not sent with GET or HEAD.</div>
          </>
        )}
        {tab === "auth" && (
          <>
            <div className="api-row">
              <label>Send as</label>
              <select value={ep.auth} aria-label="Send as" onChange={(e) => set({ auth: e.target.value })}>
                <option value="inherit">This tab’s identity (now: {activeIdentity})</option>
                <option value="none">No auth for this endpoint</option>
                {identities.filter((i) => i.kind !== "none").map((i) => <option key={i.id} value={i.id}>Always {i.name || "unnamed"}</option>)}
              </select>
            </div>
            <div className="api-dim api-lbl">Manage identities and their secrets under Auth… at the top. An Authorization header you add yourself under Headers wins over this.</div>
          </>
        )}
        {tab === "checks" && (
          <>
            {ep.checks.map((c, i) => (
              <div className="api-kv api-kv3" key={i}>
                <select value={c.t} onChange={(e) => setCheck(i, { t: e.target.value as CheckKind })}>
                  {(Object.keys(CHECK_LABELS) as CheckKind[]).map((k) => <option key={k} value={k}>{CHECK_LABELS[k]}</option>)}
                </select>
                <input value={c.v} placeholder="value" spellCheck={false} onChange={(e) => setCheck(i, { v: e.target.value })} />
                <button className="api-x" aria-label="Remove check" onClick={() => set({ checks: ep.checks.filter((_, j) => j !== i) })}>×</button>
              </div>
            ))}
            {ep.checks.length < API_LIMITS.checks && <button className="api-btn" onClick={() => set({ checks: [...ep.checks, { t: "status", v: "200" }] })}>+ Add check</button>}
            <div className="api-dim api-lbl">Shown as ticks on each result. No scripting needed.</div>
          </>
        )}
      </div>
    </div>
  );
}

/** A bare chevron: "go". */
export function RunIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

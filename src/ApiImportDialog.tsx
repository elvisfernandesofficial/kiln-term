import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Modal } from "./dialogs";
import { importText, SPEC_MAX_BYTES, type Imported } from "./apiImport";

export interface SpecFile {
  path: string;
  name: string;
  contents: string;
  mtime_ms: number;
}

interface Props {
  onImport: (imp: Imported) => void;
  /** Link the file so the tab follows it. Only offered for an OpenAPI file picked from disk. */
  onLink: (imp: Imported, file: SpecFile) => void;
  onClose: () => void;
}

const KIND: Record<Imported["kind"], string> = { openapi: "OpenAPI file", postman: "Postman collection", "postman-env": "Postman environment", curl: "curl commands" };

/** Bring requests in from another tool: paste text, pick a file, or fetch an address. Nothing is run. */
export function ApiImportDialog({ onImport, onLink, onClose }: Props) {
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<SpecFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const read = importText(text);
  const preview = text.trim() ? read : null;

  const pick = async () => {
    setErr("");
    try {
      const f = await invoke<SpecFile | null>("spec_pick");
      if (f) {
        setFile(f);
        setText(f.contents);
      }
    } catch (e) {
      setErr(String(e));
    }
  };

  const fetchUrl = async () => {
    setErr("");
    if (!/^https?:\/\//i.test(url.trim())) return setErr("Type a full web address, starting with http:// or https://");
    setBusy(true);
    try {
      const r = await invoke<{ status: number; body: string; truncated: boolean }>("http_send", { request: { method: "GET", url: url.trim(), headers: [["Accept", "application/json, application/yaml, text/yaml, */*"]], body: "" } });
      if (r.status < 200 || r.status >= 300) setErr(`The server answered ${r.status}.`);
      else if (r.truncated || r.body.length > SPEC_MAX_BYTES) setErr("That file is too large to import (limit 2 MB).");
      else {
        setFile(null);
        setText(r.body);
      }
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  };

  const data = preview && preview.ok ? preview.data : null;
  return (
    <Modal
      title="Import requests"
      onClose={onClose}
      footer={
        <>
          {data && file && data.kind === "openapi" && (
            <button className="api-btn" title="Read-only link: Kiln re-reads the file when it changes" onClick={() => { onLink(data, file); onClose(); }}>Link this file</button>
          )}
          <button className="api-btn primary" disabled={!data} onClick={() => { if (data) onImport(data); onClose(); }}>Import once</button>
        </>
      }
    >
      <div className="api-dim">Bring in an OpenAPI file (json or yaml), a Postman collection or environment, or curl commands. Nothing is sent or run: Kiln only reads it.</div>
      <div className="api-row">
        <button className="api-btn" onClick={() => void pick()}>Choose a file…</button>
        <input value={url} placeholder="or a web address of a spec" aria-label="Spec address" spellCheck={false} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void fetchUrl(); }} />
        <button className="api-btn" disabled={busy || !url.trim()} onClick={() => void fetchUrl()}>{busy ? "…" : "Fetch"}</button>
      </div>
      <textarea className="api-import-text" value={text} placeholder="…or paste it here (curl commands, a collection, a spec)" spellCheck={false} aria-label="Text to import" onChange={(e) => { setText(e.target.value); setFile(null); }} />
      {err && <div className="api-err-line">{err}</div>}
      {preview && !preview.ok && <div className="api-err-line">{preview.error}</div>}
      {data && (
        <div className="api-import-sum">
          <b>{KIND[data.kind]}</b>{data.title && data.kind !== "curl" ? `: ${data.title}` : ""}
          <div className="api-dim">
            {data.endpoints.length} endpoint{data.endpoints.length === 1 ? "" : "s"}
            {data.envs.length ? `, ${data.envs.length} environment${data.envs.length === 1 ? "" : "s"}` : ""}
            {data.identities.length ? `, ${data.identities.length} sign-in${data.identities.length === 1 ? "" : "s"}` : ""}
          </div>
          {data.notes.slice(0, 5).map((n, i) => <div key={i} className="api-hint-line api-dim">• {n}</div>)}
        </div>
      )}
    </Modal>
  );
}

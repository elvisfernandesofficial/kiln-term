import { useEffect, useState } from "react";
import { Modal } from "./dialogs";
import { API_LIMITS, identitySecret, newIdentity, type ApiPane, type AuthKind, type Identity } from "./api";
import { SecretInput, deleteSecret, secretsExist } from "./ApiSecretInput";

interface Props {
  api: ApiPane;
  onChange: (identities: Identity[], active: string) => void;
  onClose: () => void;
}

const KINDS: { kind: AuthKind; label: string }[] = [
  { kind: "none", label: "No auth" },
  { kind: "bearer", label: "Bearer token" },
  { kind: "basic", label: "Basic auth" },
  { kind: "apikey", label: "API key" },
];

const secretLabel = (k: AuthKind) => (k === "basic" ? "Password" : k === "apikey" ? "Key value" : "Token");

/** Who you can call the API as. Each identity has a type; its token, password or key goes to the OS keychain. */
export function ApiAuthDialog({ api, onChange, onClose }: Props) {
  const [sel, setSel] = useState(api.identity);
  const [has, setHas] = useState<Record<string, boolean>>({});
  const list = api.identities;
  const who = list.find((i) => i.id === sel) ?? list[0];

  useEffect(() => {
    void secretsExist(list.map((i) => identitySecret(i.id))).then(setHas);
    // Only on opening: later changes keep `has` up to date themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (next: Identity) => onChange(list.map((i) => (i.id === next.id ? next : i)), api.identity);
  const add = () => {
    if (list.length >= API_LIMITS.envs) return;
    const i = newIdentity("New identity", "bearer");
    onChange([...list, i], i.id);
    setSel(i.id);
  };
  const remove = () => {
    if (list.length <= 1) return;
    void deleteSecret(identitySecret(who.id)).catch(() => undefined);
    const rest = list.filter((i) => i.id !== who.id);
    onChange(rest, api.identity === who.id ? rest[0].id : api.identity);
    setSel(rest[0].id);
  };
  const setKind = (kind: AuthKind) => {
    // A secret of one type means something else for another, so it is not carried over.
    void deleteSecret(identitySecret(who.id)).catch(() => undefined);
    setHas((h) => ({ ...h, [identitySecret(who.id)]: false }));
    const next: Identity = { id: who.id, name: who.name, kind };
    if (kind === "apikey") next.keyIn = "header";
    update(next);
  };
  const key = identitySecret(who.id);
  return (
    <Modal title="Auth for this API tab" onClose={onClose} footer={<button className="api-btn primary" onClick={onClose}>Done</button>}>
      <div className="api-dim">Each identity is someone you can call the API as. Switch with the “as” chip. Tokens, passwords and keys are kept in your system keychain, never in saved files or exports.</div>
      <div className="api-env-two">
        <div className="api-env-list">
          {list.map((i) => (
            <button key={i.id} className={`api-env-item${i.id === who.id ? " on" : ""}`} onClick={() => setSel(i.id)}>
              {i.name || "unnamed"}{i.id === api.identity ? <span className="api-dim"> · in use</span> : null}
            </button>
          ))}
          <button className="api-btn" onClick={add} disabled={list.length >= API_LIMITS.envs}>+ New identity</button>
        </div>
        <div className="api-env-edit">
          <div className="api-row"><label>Name</label><input value={who.name} aria-label="Identity name" placeholder="Admin" onChange={(e) => update({ ...who, name: e.target.value })} /></div>
          <div className="api-row">
            <label>Type</label>
            <select value={who.kind} aria-label="Type" onChange={(e) => setKind(e.target.value as AuthKind)}>
              {KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
              <option disabled>OAuth 2.0 (later)</option>
            </select>
          </div>
          {who.kind === "basic" && <div className="api-row"><label>Username</label><input value={who.user ?? ""} spellCheck={false} onChange={(e) => update({ ...who, user: e.target.value })} /></div>}
          {who.kind === "apikey" && (
            <>
              <div className="api-row"><label>Key name</label><input value={who.keyName ?? ""} placeholder="X-API-Key" spellCheck={false} onChange={(e) => update({ ...who, keyName: e.target.value })} /></div>
              <div className="api-row">
                <label>Send in</label>
                <select value={who.keyIn ?? "header"} aria-label="Send in" onChange={(e) => update({ ...who, keyIn: e.target.value === "query" ? "query" : "header" })}>
                  <option value="header">Header</option>
                  <option value="query">Query string</option>
                </select>
              </div>
            </>
          )}
          {who.kind !== "none" && (
            <>
              <div className="api-row"><label>{secretLabel(who.kind)}</label><SecretInput secretKey={key} label={secretLabel(who.kind)} exists={!!has[key]} onChanged={(x) => setHas((h) => ({ ...h, [key]: x }))} /></div>
              <div className="api-dim api-hint-line">🔒 Stored in your system keychain.</div>
            </>
          )}
          <div className="api-row"><button className="api-btn danger" onClick={remove} disabled={list.length <= 1} title={list.length <= 1 ? "Keep at least one identity" : undefined}>Delete identity</button></div>
        </div>
      </div>
    </Modal>
  );
}

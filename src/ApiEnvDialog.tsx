import { useState } from "react";
import { Modal } from "./dialogs";
import { API_LIMITS, apiId, type Env } from "./api";

interface Props {
  envs: Env[];
  active: string;
  onChange: (envs: Env[], active: string) => void;
  onClose: () => void;
}

/** Create, rename, copy and delete environments and edit their variables. */
export function ApiEnvDialog({ envs, active, onChange, onClose }: Props) {
  const [sel, setSel] = useState(active);
  const env = envs.find((e) => e.id === sel) ?? envs[0];
  const update = (next: Env) => onChange(envs.map((e) => (e.id === next.id ? next : e)), active);
  const add = () => {
    if (envs.length >= API_LIMITS.envs) return;
    const e: Env = { id: apiId(), name: "new environment", vars: [{ k: "baseUrl", v: "https://" }] };
    onChange([...envs, e], active);
    setSel(e.id);
  };
  const copy = () => {
    if (envs.length >= API_LIMITS.envs) return;
    const e: Env = { ...env, id: apiId(), name: `${env.name} copy`, vars: env.vars.map((v) => ({ ...v })) };
    onChange([...envs, e], active);
    setSel(e.id);
  };
  const remove = () => {
    if (envs.length <= 1) return;
    const rest = envs.filter((e) => e.id !== env.id);
    onChange(rest, active === env.id ? rest[0].id : active);
    setSel(rest[0].id);
  };
  const setVar = (i: number, patch: Partial<{ k: string; v: string }>) => update({ ...env, vars: env.vars.map((v, j) => (j === i ? { ...v, ...patch } : v)) });
  return (
    <Modal title="Environments" onClose={onClose} footer={<button className="api-btn primary" onClick={onClose}>Done</button>}>
      <div className="api-dim">Make as many as you need and name them anything. Each has its own values for {"{{variables}}"} such as baseUrl.</div>
      <div className="api-env-two">
        <div className="api-env-list">
          {envs.map((e) => (
            <button key={e.id} className={`api-env-item${e.id === env.id ? " on" : ""}`} onClick={() => setSel(e.id)}>
              {e.name || "unnamed"}{e.id === active ? <span className="api-dim"> · in use</span> : null}
            </button>
          ))}
          <button className="api-btn" onClick={add} disabled={envs.length >= API_LIMITS.envs}>+ New environment</button>
        </div>
        <div className="api-env-edit">
          <div className="api-row">
            <input value={env.name} aria-label="Environment name" onChange={(e) => update({ ...env, name: e.target.value })} />
            <button className="api-btn" onClick={copy}>Duplicate</button>
            <button className="api-btn danger" onClick={remove} disabled={envs.length <= 1} title={envs.length <= 1 ? "Keep at least one environment" : undefined}>Delete</button>
          </div>
          {env.vars.map((v, i) => (
            <div className="api-kv api-kv3" key={i}>
              <input value={v.k} placeholder="name" spellCheck={false} onChange={(e) => setVar(i, { k: e.target.value })} />
              <input value={v.v} placeholder="value" spellCheck={false} onChange={(e) => setVar(i, { v: e.target.value })} />
              <button className="api-x" aria-label="Remove variable" onClick={() => update({ ...env, vars: env.vars.filter((_, j) => j !== i) })}>×</button>
            </div>
          ))}
          {env.vars.length < API_LIMITS.vars && <button className="api-btn" onClick={() => update({ ...env, vars: [...env.vars, { k: "", v: "" }] })}>+ Add variable</button>}
        </div>
      </div>
    </Modal>
  );
}

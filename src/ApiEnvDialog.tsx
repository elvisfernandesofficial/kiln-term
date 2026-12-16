import { useEffect, useState } from "react";
import { Modal } from "./dialogs";
import { API_LIMITS, apiId, isSensitiveName, newVar, varSecret, type Env, type EnvVar } from "./api";
import { SecretInput, deleteSecret, saveSecret, secretsExist } from "./ApiSecretInput";
import { readSecret } from "./apiSend";

interface Props {
  envs: Env[];
  active: string;
  onChange: (envs: Env[], active: string) => void;
  onClose: () => void;
}

const why = (e: unknown): string => (typeof e === "string" ? e : e instanceof Error ? e.message : "unknown error");

/** Create, rename, copy and delete environments and edit their variables. A locked variable is a secret kept in the OS keychain. */
export function ApiEnvDialog({ envs, active, onChange, onClose }: Props) {
  const [sel, setSel] = useState(active);
  const [has, setHas] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const env = envs.find((e) => e.id === sel) ?? envs[0];

  useEffect(() => {
    void secretsExist(envs.flatMap((e) => e.vars.filter((v) => v.secret).map((v) => varSecret(v.id)))).then((found) => setHas((h) => ({ ...found, ...h })));
    // Only on opening: later changes keep `has` up to date themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (next: Env) => onChange(envs.map((e) => (e.id === next.id ? next : e)), active);
  const add = () => {
    if (envs.length >= API_LIMITS.envs) return;
    const e: Env = { id: apiId(), name: "new environment", vars: [newVar("baseUrl", "https://")] };
    onChange([...envs, e], active);
    setSel(e.id);
  };
  const copy = async () => {
    if (envs.length >= API_LIMITS.envs) return;
    // Secret values are copied too, so the copy works straight away.
    const vars: EnvVar[] = [];
    for (const v of env.vars) {
      const n = { ...v, id: apiId() };
      if (v.secret) {
        try {
          const value = await readSecret(varSecret(v.id));
          if (value) await saveSecret(varSecret(n.id), value);
        } catch (e) {
          setError(`Could not copy a secret: ${why(e)}`);
        }
      }
      vars.push(n);
    }
    const e: Env = { id: apiId(), name: `${env.name} copy`, vars };
    onChange([...envs, e], active);
    setSel(e.id);
    setHas((h) => ({ ...h, ...Object.fromEntries(vars.filter((v) => v.secret).map((v) => [varSecret(v.id), true])) }));
  };
  const remove = () => {
    if (envs.length <= 1) return;
    for (const v of env.vars) if (v.secret) void deleteSecret(varSecret(v.id)).catch(() => undefined);
    const rest = envs.filter((e) => e.id !== env.id);
    onChange(rest, active === env.id ? rest[0].id : active);
    setSel(rest[0].id);
  };
  const setVar = (id: string, patch: Partial<EnvVar>) => update({ ...env, vars: env.vars.map((v) => (v.id === id ? { ...v, ...patch } : v)) });
  const removeVar = (v: EnvVar) => {
    if (v.secret) void deleteSecret(varSecret(v.id)).catch(() => undefined);
    update({ ...env, vars: env.vars.filter((x) => x.id !== v.id) });
  };
  /** Lock moves the value into the keychain; unlock brings it back out. A failure leaves the variable as it was. */
  const toggleLock = async (v: EnvVar) => {
    setError("");
    try {
      if (!v.secret) {
        if (v.v) await saveSecret(varSecret(v.id), v.v);
        setHas((h) => ({ ...h, [varSecret(v.id)]: !!v.v }));
        setVar(v.id, { secret: true, v: "" });
      } else {
        const value = (await readSecret(varSecret(v.id))) ?? "";
        await deleteSecret(varSecret(v.id));
        setHas((h) => ({ ...h, [varSecret(v.id)]: false }));
        const { secret: _drop, ...rest } = v;
        update({ ...env, vars: env.vars.map((x) => (x.id === v.id ? { ...rest, v: value } : x)) });
      }
    } catch (e) {
      setError(`The system keychain did not allow that. ${why(e)}`);
    }
  };

  return (
    <Modal title="Environments" onClose={onClose} footer={<button className="api-btn primary" onClick={onClose}>Done</button>}>
      <div className="api-dim">Make as many as you need and name them anything. A locked variable is a secret: it is kept in your system keychain and left out of saved files and exports.</div>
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
            <button className="api-btn" onClick={() => void copy()}>Duplicate</button>
            <button className="api-btn danger" onClick={remove} disabled={envs.length <= 1} title={envs.length <= 1 ? "Keep at least one environment" : undefined}>Delete</button>
          </div>
          {env.vars.map((v) => (
            <div key={v.id}>
              <div className="api-kv api-kv4">
                <input value={v.k} placeholder="name" spellCheck={false} onChange={(e) => setVar(v.id, { k: e.target.value })} />
                {v.secret ? (
                  <SecretInput secretKey={varSecret(v.id)} label={`Value of ${v.k || "variable"}`} exists={!!has[varSecret(v.id)]} onChanged={(x) => setHas((h) => ({ ...h, [varSecret(v.id)]: x }))} />
                ) : (
                  <input value={v.v} placeholder="value" spellCheck={false} onChange={(e) => setVar(v.id, { v: e.target.value })} />
                )}
                <button className={`api-lock${v.secret ? " on" : ""}`} title={v.secret ? "Secret (in the keychain). Click to make it a normal variable." : "Click to keep this value in the keychain as a secret"} aria-label={v.secret ? "Unlock variable" : "Lock variable as secret"} aria-pressed={!!v.secret} onClick={() => void toggleLock(v)}>🔒</button>
                <button className="api-x" aria-label="Remove variable" onClick={() => removeVar(v)}>×</button>
              </div>
              {!v.secret && isSensitiveName(v.k) && v.v && <div className="api-dim api-hint-line">“{v.k}” looks like a secret. Click the lock to keep it in the keychain.</div>}
            </div>
          ))}
          {env.vars.length < API_LIMITS.vars && <button className="api-btn" onClick={() => update({ ...env, vars: [...env.vars, newVar()] })}>+ Add variable</button>}
          {error && <div className="api-err-line">{error}</div>}
        </div>
      </div>
    </Modal>
  );
}

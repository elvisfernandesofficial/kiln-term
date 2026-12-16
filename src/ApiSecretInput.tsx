import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";

const why = (e: unknown): string => (typeof e === "string" ? e : e instanceof Error ? e.message : "unknown error");

export const saveSecret = (key: string, value: string): Promise<void> => invoke("secret_set", { key, value });
export const deleteSecret = (key: string): Promise<void> => invoke("secret_delete", { key }).then(() => undefined);

/** Which of the named secrets exist in the keychain, without reading their values. */
export async function secretsExist(keys: string[]): Promise<Record<string, boolean>> {
  if (keys.length === 0) return {};
  try {
    const found = await invoke<boolean[]>("secret_exists", { keys });
    return Object.fromEntries(keys.map((k, i) => [k, !!found[i]]));
  } catch {
    return {};
  }
}

interface Props {
  /** Keychain name of this secret. */
  secretKey: string;
  exists: boolean;
  /** Called after the secret was saved or removed. */
  onChanged: (exists: boolean) => void;
  placeholder?: string;
  label: string;
}

/**
 * A field for one secret. What is typed goes straight to the OS keychain when the field loses focus
 * and is never kept in Kiln's saved data. The field is empty afterwards; "saved" shows it is stored.
 */
export function SecretInput({ secretKey, exists, onChanged, placeholder = "value", label }: Props) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const commit = async () => {
    if (!value) return;
    try {
      await saveSecret(secretKey, value);
      setValue("");
      setError("");
      onChanged(true);
    } catch (e) {
      setError(`Not saved. ${why(e)}`);
    }
  };
  const remove = async () => {
    try {
      await deleteSecret(secretKey);
      setError("");
      onChanged(false);
    } catch (e) {
      setError(`Could not remove it. ${why(e)}`);
    }
  };
  return (
    <div className="api-secret-wrap">
      <div className="api-secret">
        <input
          type="password"
          autoComplete="off"
          aria-label={label}
          value={value}
          placeholder={exists ? "🔒 saved in keychain (type to replace)" : placeholder}
          spellCheck={false}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void commit(); } }}
        />
        {exists && <button className="api-link" onClick={() => void remove()}>Remove</button>}
      </div>
      {error && <div className="api-err-line">{error}</div>}
    </div>
  );
}

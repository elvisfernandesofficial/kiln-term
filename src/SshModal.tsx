import { useState } from "react";
import { Modal } from "./dialogs";
import { describe, MAX_PROFILES, sshProblem, type SshProfile } from "./ssh";
import { uid } from "./state";

interface Props {
  profiles: SshProfile[];
  onChange: (profiles: SshProfile[]) => void;
  onConnect: (p: SshProfile) => void;
  onClose: () => void;
}

interface Draft {
  id: string;
  name: string;
  host: string;
  user: string;
  port: string;
  identity: string;
  jump: string;
}

const toDraft = (p?: SshProfile): Draft => ({
  id: p?.id ?? uid(),
  name: p?.name ?? "",
  host: p?.host ?? "",
  user: p?.user ?? "",
  port: p?.port ? String(p.port) : "",
  identity: p?.identity ?? "",
  jump: p?.jump ?? "",
});

function fromDraft(d: Draft): { profile?: SshProfile; error?: string } {
  const port = d.port.trim() ? Number(d.port.trim()) : undefined;
  const t = { host: d.host.trim(), user: d.user.trim() || undefined, port, identity: d.identity.trim() || undefined, jump: d.jump.trim() || undefined };
  const error = sshProblem(t);
  if (error) return { error };
  return { profile: { id: d.id, name: d.name.trim() || describe(t), ...t } };
}

/** List, add, edit and open SSH profiles. */
export function SshModal({ profiles, onChange, onConnect, onClose }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft((d) => (d ? { ...d, [k]: e.target.value } : d));

  const save = () => {
    if (!draft) return;
    const { profile, error } = fromDraft(draft);
    if (!profile) return setError(error ?? "Check the fields.");
    onChange(profiles.some((p) => p.id === profile.id) ? profiles.map((p) => (p.id === profile.id ? profile : p)) : [...profiles, profile]);
    setDraft(null);
    setError(null);
  };

  if (draft) {
    return (
      <Modal
        title={profiles.some((p) => p.id === draft.id) ? "Edit SSH profile" : "New SSH profile"}
        onClose={() => { setDraft(null); setError(null); }}
        footer={
          <>
            <button className="btn" onClick={() => { setDraft(null); setError(null); }}>Cancel</button>
            <button className="btn primary" onClick={save}>Save</button>
          </>
        }
      >
        <form className="ssh-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="row"><span>Name</span><input autoFocus value={draft.name} onChange={set("name")} placeholder="Production server" /></label>
          <label className="row"><span>Host</span><input value={draft.host} onChange={set("host")} placeholder="example.com or a name from ~/.ssh/config" spellCheck={false} /></label>
          <label className="row"><span>User</span><input value={draft.user} onChange={set("user")} placeholder="optional" spellCheck={false} /></label>
          <label className="row"><span>Port</span><input value={draft.port} onChange={set("port")} placeholder="22" inputMode="numeric" spellCheck={false} /></label>
          <label className="row"><span>Key file</span><input value={draft.identity} onChange={set("identity")} placeholder="optional, e.g. ~/.ssh/id_ed25519" spellCheck={false} /></label>
          <label className="row"><span>Jump host</span><input value={draft.jump} onChange={set("jump")} placeholder="optional, e.g. bastion.example.com" spellCheck={false} /></label>
          <p className="muted">
            Kiln never stores passwords or key passphrases. If the server asks for one, you type it in the terminal, like in any ssh session. The key file
            field only remembers where the file is.
          </p>
          {error && <p className="warn" role="alert">{error}</p>}
          <button type="submit" hidden />
        </form>
      </Modal>
    );
  }

  return (
    <Modal
      title="SSH profiles"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Close</button>
          <button className="btn primary" disabled={profiles.length >= MAX_PROFILES} onClick={() => setDraft(toDraft())}>Add profile</button>
        </>
      }
    >
      {profiles.length === 0 ? (
        <p className="muted">No profiles yet. A profile saves how to reach a server, and opens it as a terminal tab with one click. Kiln uses the ssh program on this computer.</p>
      ) : (
        <ul className="cmd-list">
          {profiles.map((p) => (
            <li key={p.id} className="cmd-item ssh-item">
              <span>
                <strong>{p.name}</strong>
                <span className="muted"> {describe(p)}</span>
              </span>
              <span className="ssh-actions">
                <button className="btn primary" onClick={() => onConnect(p)}>Connect</button>
                <button className="btn" onClick={() => setDraft(toDraft(p))}>Edit</button>
                <button className="btn danger" onClick={() => onChange(profiles.filter((x) => x.id !== p.id))}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

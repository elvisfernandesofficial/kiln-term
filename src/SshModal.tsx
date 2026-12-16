import { useState } from "react";
import { Modal } from "./dialogs";
import { describe, MAX_PROFILES, sshProblem, type SshProfile } from "./ssh";
import { uid } from "./state";
import { pickKeyFile } from "./portableIO";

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

function Field({ label, hint, grow, children }: { label: string; hint?: string; grow?: boolean; children: React.ReactNode }) {
  return (
    <label className={`ssh-field${grow ? " grow" : ""}`}>
      <span className="ssh-label">{label}</span>
      {children}
      {hint && <span className="muted ssh-hint">{hint}</span>}
    </label>
  );
}

/** What the draft will run, for display only; null while it is not valid yet. */
function previewOf(d: Draft): { label: string; command: string } | null {
  const { profile } = fromDraft(d);
  if (!profile) return null;
  const args = [
    ...(profile.port ? ["-p", String(profile.port)] : []),
    ...(profile.identity ? ["-i", /\s/.test(profile.identity) ? `"${profile.identity}"` : profile.identity] : []),
    ...(profile.jump ? ["-J", profile.jump] : []),
    describe({ host: profile.host, user: profile.user }),
  ];
  return { label: describe({ host: profile.host, user: profile.user }), command: `ssh ${args.join(" ")}` };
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

  const browse = async () => {
    try {
      const path = await pickKeyFile();
      if (path) setDraft((d) => (d ? { ...d, identity: path } : d));
    } catch (e) {
      setError(`Could not open the file picker: ${String(e)}`);
    }
  };

  if (draft) {
    const preview = previewOf(draft);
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
          <Field label="Name" hint="Optional. Shown in menus. Defaults to user@host.">
            <input autoFocus value={draft.name} onChange={set("name")} placeholder={preview?.label ?? "Production server"} />
          </Field>
          <div className="ssh-pair">
            <Field label="Host" hint="A server name or IP address, or a name from your ~/.ssh/config." grow>
              <input value={draft.host} onChange={set("host")} placeholder="example.com" spellCheck={false} />
            </Field>
            <Field label="Port" hint="Usually 22.">
              <input className="ssh-port" value={draft.port} onChange={set("port")} placeholder="22" inputMode="numeric" spellCheck={false} />
            </Field>
          </div>
          <Field label="User" hint="Optional if your ssh config already knows it.">
            <input value={draft.user} onChange={set("user")} placeholder="your username on the server" spellCheck={false} />
          </Field>
          <Field label="Private key file" hint="Optional. Leave empty to use your ssh agent or default keys, or a password typed in the terminal.">
            <div className="ssh-file">
              <input value={draft.identity} onChange={set("identity")} placeholder="Choose a file, for example id_ed25519" spellCheck={false} />
              <button type="button" className="btn" onClick={() => void browse()}>Browse…</button>
              {draft.identity && <button type="button" className="btn" title="Remove the key file" onClick={() => setDraft({ ...draft, identity: "" })}>Clear</button>}
            </div>
          </Field>
          <details className="ssh-adv" open={!!draft.jump}>
            <summary>Advanced</summary>
            <Field label="Jump host" hint="Optional. Connect through another server first, for example bastion.example.com.">
              <input value={draft.jump} onChange={set("jump")} placeholder="bastion.example.com" spellCheck={false} />
            </Field>
          </details>
          {preview && <p className="ssh-preview">Runs: <code>{preview.command}</code></p>}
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

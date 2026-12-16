import { useState } from "react";
import { Modal } from "./dialogs";
import { cleanSnippet, SNIPPET_LIMITS, type Snippet } from "./snippets";
import { MAX_STARTUP_LINES, startupSummary } from "./startup";
import { uid } from "./state";

interface Props {
  snippets: Snippet[];
  onChange: (next: Snippet[]) => void;
  onImport: () => void;
  onExport: () => void;
  onClose: () => void;
}

/** Create, edit and delete saved snippets; import and export them as a file. */
export function SnippetsDialog({ snippets, onChange, onImport, onExport, onClose }: Props) {
  // `null` = not editing; "new" = adding; otherwise the id being edited.
  const [editing, setEditing] = useState<string | "new" | null>(snippets.length === 0 ? "new" : null);
  const [name, setName] = useState("");
  const [command, setCommand] = useState("");
  const clean = cleanSnippet(name, command);

  const start = (s?: Snippet) => {
    setEditing(s ? s.id : "new");
    setName(s?.name ?? "");
    setCommand(s?.command ?? "");
  };
  const save = () => {
    if (!clean || !editing) return;
    onChange(editing === "new" ? [...snippets, { id: uid(), ...clean }] : snippets.map((s) => (s.id === editing ? { ...s, ...clean } : s)));
    setEditing(null);
    setName("");
    setCommand("");
  };

  return (
    <Modal
      title="Snippets"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onImport}>Import…</button>
          <button className="btn" onClick={onExport} disabled={snippets.length === 0}>Export…</button>
          <button className="btn" onClick={onClose}>Close</button>
        </>
      }
    >
      <p className="muted">
        Saved commands. Press Ctrl+Shift+S (Cmd+Shift+S on a Mac) to pick one. Enter types the
        snippet at your prompt so you can edit it; Ctrl/Cmd+Enter types it and presses Enter.
      </p>
      {snippets.length === 0 && editing === null && <p className="muted">You have no snippets yet.</p>}
      <ul className="snip-list">
        {snippets.map((s) => (
          <li key={s.id} className="snip-item">
            <div className="snip-text">
              <strong>{s.name}</strong>
              <code>{startupSummary(s.command)}</code>
            </div>
            <button className="link" onClick={() => start(s)}>edit</button>
            <button className="link" onClick={() => onChange(snippets.filter((x) => x.id !== s.id))}>delete</button>
          </li>
        ))}
      </ul>
      {editing ? (
        <div className="snip-form">
          <input
            autoFocus
            className="snip-name"
            placeholder="Name, for example: Start dev server"
            maxLength={SNIPPET_LIMITS.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <textarea
            className="startup-text"
            spellCheck={false}
            placeholder={"npm run dev"}
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
            }}
          />
          <p className="muted">Up to {MAX_STARTUP_LINES} lines. Each line is sent followed by Enter when you run the snippet.</p>
          <div className="snip-actions">
            <button className="btn" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn primary" disabled={!clean} onClick={save}>{editing === "new" ? "Add snippet" : "Save snippet"}</button>
          </div>
        </div>
      ) : (
        <button className="btn" onClick={() => start()}>+ New snippet</button>
      )}
    </Modal>
  );
}

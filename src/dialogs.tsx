import { useEffect, useMemo, useState } from "react";
import { cleanStartup, MAX_STARTUP_LINES } from "./startup";
import { missingShells, summarize, type PortableFile, type StartupEntry } from "./portable";
import type { Workspace } from "./state";
import { leaves } from "./panes";
import type { BusyPane } from "./running";
import { shellName, type ShellInfo } from "./shells";

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal-body">{children}</div>
        <div className="modal-foot">{footer}</div>
      </div>
    </div>
  );
}

function CommandList({ entries }: { entries: StartupEntry[] }) {
  return (
    <ul className="cmd-list">
      {entries.map((e, i) => (
        <li key={i} className="cmd-item">
          <span className="muted">Tab "{e.tab}", pane {e.pane}</span>
          <code>{e.command}</code>
        </li>
      ))}
    </ul>
  );
}

/** Edit the command a pane types into its shell when it starts. */
export function StartupEditor({ value, blocked, onSave, onClose }: { value?: string; blocked: boolean; onSave: (v?: string) => void; onClose: () => void }) {
  const [text, setText] = useState(value ?? "");
  const cleaned = cleanStartup(text);
  return (
    <Modal
      title="Startup command"
      onClose={onClose}
      footer={
        <>
          {value && <button className="btn danger" onClick={() => onSave(undefined)}>Remove</button>}
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={() => onSave(cleaned)}>Save</button>
        </>
      }
    >
      <p className="muted">
        Typed into this terminal as soon as its shell is ready, one line at a time (up to {MAX_STARTUP_LINES} lines). It runs when a terminal
        is started, not when Kiln restores a terminal from the last session, unless you turn that on in Settings.
      </p>
      {blocked && <p className="warn">This workspace was imported and its startup commands are blocked. This one will not run until you allow them.</p>}
      <textarea
        className="startup-text"
        autoFocus
        spellCheck={false}
        value={text}
        placeholder={"cd ~/project\nnpm run dev"}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) onSave(cleaned);
        }}
      />
    </Modal>
  );
}

export interface ImportChoice {
  allowStartup: boolean;
  onClash: "rename" | "replace";
}

/** Shows what a workspace file contains and asks before anything is added. */
export function ImportDialog({ file, fileName, existingNames, shells, onConfirm, onClose }: {
  file: PortableFile;
  fileName: string;
  existingNames: string[];
  shells: ShellInfo[];
  onConfirm: (c: ImportChoice) => void;
  onClose: () => void;
}) {
  const sums = useMemo(() => summarize(file), [file]);
  const missing = useMemo(() => missingShells(file, shells.map((s) => s.id)), [file, shells]);
  const clashes = sums.filter((s) => existingNames.includes(s.name));
  const startupCount = sums.reduce((n, s) => n + s.startup.length, 0);
  const [allow, setAllow] = useState(false);
  const [clash, setClash] = useState<"rename" | "replace">("rename");
  return (
    <Modal
      title="Import workspaces"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={() => onConfirm({ allowStartup: allow && startupCount > 0, onClash: clash })}>
            Import {sums.length === 1 ? "workspace" : `${sums.length} workspaces`}
          </button>
        </>
      }
    >
      <p className="muted">
        <strong>{fileName}</strong>. Nothing in this file has been run. It is only added when you press Import.
      </p>
      {sums.map((s, i) => (
        <div className="imp-ws" key={i}>
          <h4>{s.name}</h4>
          <div className="muted">{s.tabs} {s.tabs === 1 ? "tab" : "tabs"}, {s.panes} {s.panes === 1 ? "pane" : "panes"}</div>
          {s.startup.length > 0 && (
            <>
              <div className="warn">⚡ {s.startup.length} startup {s.startup.length === 1 ? "command" : "commands"}. Read them before you allow them:</div>
              <CommandList entries={s.startup} />
            </>
          )}
        </div>
      ))}
      {startupCount > 0 && (
        <label className="check">
          <input type="checkbox" checked={allow} onChange={(e) => setAllow(e.target.checked)} />
          <span>
            Allow these startup commands to run. Leave this off to import them blocked; you can review and allow them later from the
            workspace menu.
          </span>
        </label>
      )}
      {clashes.length > 0 && (
        <div className="imp-ws">
          <div className="warn">
            {clashes.length === 1 ? `A workspace named "${clashes[0].name}" already exists.` : `${clashes.length} workspaces share a name with existing ones.`}
          </div>
          <label className="check">
            <input type="radio" name="clash" checked={clash === "rename"} onChange={() => setClash("rename")} />
            <span>Keep both (the imported one gets a number added to its name)</span>
          </label>
          <label className="check">
            <input type="radio" name="clash" checked={clash === "replace"} onChange={() => setClash("replace")} />
            <span>Replace the existing one (its terminals are closed)</span>
          </label>
        </div>
      )}
      {missing.length > 0 && (
        <p className="warn">
          Not available on this computer: {missing.map((m) => shellName(shells, m)).join(", ")}. Those terminals will use your default shell.
        </p>
      )}
      <p className="muted">Folders are checked when each terminal starts. If one does not exist here, that terminal starts in your home folder.</p>
    </Modal>
  );
}

/** Review a workspace's blocked startup commands, then allow, keep blocked, or remove them. */
export function StartupReview({ workspace, onAllow, onRemove, onClose }: { workspace: Workspace; onAllow: () => void; onRemove: () => void; onClose: () => void }) {
  const entries = workspace.tabs.flatMap((t) =>
    leaves(t.root).flatMap((l, i) => (l.startup ? [{ tab: t.title, pane: i + 1, command: l.startup }] : [])),
  );
  return (
    <Modal
      title={`Startup commands in "${workspace.name}"`}
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" onClick={onRemove}>Remove all</button>
          <button className="btn" onClick={onClose}>Keep blocked</button>
          {workspace.startupUntrusted && <button className="btn primary" onClick={onAllow}>Allow</button>}
        </>
      }
    >
      {entries.length === 0 ? (
        <p className="muted">There are no startup commands in this workspace.</p>
      ) : (
        <>
          <p className="muted">
            {workspace.startupUntrusted
              ? "These commands came from an imported file and have not run. If you allow them, they run the next time each terminal starts, or when you choose \"Run startup command now\"."
              : "These commands run when their terminals start."}
          </p>
          <CommandList entries={entries} />
        </>
      )}
    </Modal>
  );
}

/** Asks before restarting, because restarting stops every program running in a terminal. */
export function RestartDialog({ version, terminals, onRestart, onClose }: { version: string; terminals: number; onRestart: () => void; onClose: () => void }) {
  return (
    <Modal
      title={`Restart to install ${version}?`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Not now</button>
          <button className="btn primary" onClick={onRestart}>Restart and update</button>
        </>
      }
    >
      <p>
        Kiln Terminal will close and reopen. {terminals > 0 && <>Your {terminals === 1 ? "open terminal" : `${terminals} open terminals`} will be closed, so any program still running in {terminals === 1 ? "it" : "them"} (a build, a server, an editor, an SSH session) will stop. </>}
        Finish or save that work first if you need to.
      </p>
      <p className="muted">Your workspaces, tabs, splits and folders are restored when Kiln reopens.</p>
    </Modal>
  );
}

export function ReleaseNotesDialog({ version, notes, onClose }: { version: string; notes: string; onClose: () => void }) {
  return (
    <Modal title={`What's new in ${version}`} onClose={onClose} footer={<button className="btn" onClick={onClose}>Close</button>}>
      <pre className="release-notes">{notes.trim() || "No release notes were provided for this version."}</pre>
    </Modal>
  );
}

export function CloseWorkspaceDialog({ name, mode, busy, onConfirm, onClose }: { name: string; mode: "close" | "delete" | "deleteSaved"; busy: BusyPane[]; onConfirm: () => void; onClose: () => void }) {
  const del = mode !== "close";
  const running = busy.length > 0;
  return (
    <Modal
      title={del ? `Delete "${name}" permanently?` : `Close "${name}"?`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose} autoFocus>Cancel</button>
          <button className={`btn ${del ? "danger" : "primary"}`} onClick={onConfirm}>
            {del ? (running ? "Stop programs and delete" : "Delete permanently") : "Stop programs and close"}
          </button>
        </>
      }
    >
      {del && (
        <p>
          This permanently deletes <strong>{name}</strong> with its tabs, split panes, folders and settings. <strong>This cannot be undone.</strong> To keep it for later, close it instead.
        </p>
      )}
      {running && (
        <>
          <p>These programs are still running in this workspace and will be stopped:</p>
          <ul className="busy-list">
            {busy.map((b) => (
              <li key={b.paneId}>
                <strong>{b.tab}</strong>
                {b.lines.map((l, i) => (
                  <div key={i} className="busy-line">{l}</div>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      {!del && (
        <p className="muted">
          The workspace stays in your saved list, with its tabs, folders and settings. Reopen it any time to start fresh terminals in the same folders.
        </p>
      )}
    </Modal>
  );
}

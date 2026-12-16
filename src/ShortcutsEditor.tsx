import { useEffect, useMemo, useState } from "react";
import { ACTIONS, bindingFor, comboFromEvent, displayCombo, type Settings } from "./settings";
import { CATEGORIES, categoryOf } from "./categories";
import { commandTitle } from "./help";
import { checkCombo, conflictsFor, exportBindings, isCustomized, parseBindings, withBinding, withoutBinding } from "./shortcuts";
import { openTextFile, saveTextFile } from "./portableIO";

interface Props {
  settings: Settings;
  onChange: (keybindings: Record<string, string>) => void;
  /** Lets the dialog know that Esc should cancel recording instead of closing it. */
  onRecording: (on: boolean) => void;
}

type Msg =
  | { kind: "blocked"; id: string; text: string }
  | { kind: "pending"; id: string; combo: string; conflicts: string[]; warn?: string }
  | { kind: "info"; text: string };

export function ShortcutsEditor({ settings, onChange, onRecording }: Props) {
  const [recording, setRecording] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [msg, setMsg] = useState<Msg | null>(null);

  useEffect(() => onRecording(recording !== null), [recording, onRecording]);
  useEffect(() => () => onRecording(false), [onRecording]);

  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRecording(null);
      const combo = comboFromEvent(e);
      if (!combo) return;
      const id = recording;
      setRecording(null);
      const check = checkCombo(combo);
      if (check.level === "blocked") return setMsg({ kind: "blocked", id, text: check.reason });
      const conflicts = conflictsFor(settings, id, combo);
      if (check.level === "warn" || conflicts.length) return setMsg({ kind: "pending", id, combo, conflicts, warn: check.level === "warn" ? check.reason : undefined });
      setMsg(null);
      onChange(withBinding(settings.keybindings, id, combo));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, settings, onChange]);

  const apply = (m: Extract<Msg, { kind: "pending" }>) => {
    let map = withBinding(settings.keybindings, m.id, m.combo);
    for (const other of m.conflicts) map = withBinding(map, other, "");
    onChange(map);
    setMsg(null);
  };

  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      ACTIONS.filter((a) => {
        if (!q) return true;
        const key = displayCombo(bindingFor(settings, a.id)).toLowerCase();
        return a.title.toLowerCase().includes(q) || key.includes(q) || categoryOf(a.id).toLowerCase().includes(q);
      }),
    [q, settings],
  );

  const exportFile = async () => {
    try {
      const path = await saveTextFile("kiln-keybindings.json", exportBindings(settings), "Export keyboard shortcuts");
      if (path) setMsg({ kind: "info", text: `Exported to ${path}.` });
    } catch (e) {
      setMsg({ kind: "info", text: `Export failed: ${String(e)}` });
    }
  };

  const importFile = async () => {
    try {
      const picked = await openTextFile("Import keyboard shortcuts");
      if (!picked) return;
      const parsed = parseBindings(picked.contents);
      if (!parsed.ok) return setMsg({ kind: "info", text: `Could not import ${picked.name}: ${parsed.error}` });
      onChange(parsed.keybindings);
      const n = Object.keys(parsed.keybindings).length;
      setMsg({ kind: "info", text: `Imported ${n} custom ${n === 1 ? "shortcut" : "shortcuts"} (replacing your previous ones).${parsed.skipped.length ? ` Skipped ${parsed.skipped.length}: ${parsed.skipped.slice(0, 3).join("; ")}${parsed.skipped.length > 3 ? "…" : ""}` : ""}` });
    } catch (e) {
      setMsg({ kind: "info", text: `Import failed: ${String(e)}` });
    }
  };

  const customCount = Object.keys(settings.keybindings).length;

  return (
    <>
      <div className="sc-tools">
        <input type="search" placeholder="Search actions or keys…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search shortcuts" />
        <button className="btn" onClick={() => void importFile()}>Import…</button>
        <button className="btn" onClick={() => void exportFile()}>Export…</button>
        <button className="btn" disabled={customCount === 0} onClick={() => { onChange({}); setMsg({ kind: "info", text: "All shortcuts are back to their defaults." }); }}>Reset all</button>
      </div>
      <p className="muted">Click a key, then press the new combination. Esc cancels. Keys the terminal needs (like Ctrl+C) are protected.</p>
      {msg?.kind === "info" && <div className="sc-msg" role="status">{msg.text}</div>}
      {CATEGORIES.map((cat) => {
        const list = rows.filter((a) => categoryOf(a.id) === cat);
        if (!list.length) return null;
        return (
          <div key={cat}>
            <div className="sc-cat">{cat}</div>
            {list.map((a) => {
              const bound = bindingFor(settings, a.id);
              const m = msg && msg.kind !== "info" && msg.id === a.id ? msg : null;
              return (
                <div key={a.id}>
                  <div className="sc-row">
                    <span className="sc-title">{a.title}{isCustomized(settings, a.id) && <> <span className="sc-custom">custom</span></>}</span>
                    <button className={`key${recording === a.id ? " recording" : ""}`} onClick={() => { setMsg(null); setRecording(a.id); }}>
                      {recording === a.id ? "Press keys…" : displayCombo(bound)}
                    </button>
                    <button className="link" title="Back to the default key" disabled={!isCustomized(settings, a.id)} onClick={() => { onChange(withoutBinding(settings.keybindings, a.id)); setMsg(null); }}>reset</button>
                    <button className="link" title="Remove this shortcut" disabled={!bound} onClick={() => { onChange(withBinding(settings.keybindings, a.id, "")); setMsg(null); }}>clear</button>
                  </div>
                  {m?.kind === "blocked" && <div className="sc-msg blocked" role="alert">Can't use that: {m.text}</div>}
                  {m?.kind === "pending" && (
                    <div className={`sc-msg ${m.warn ? "warn" : ""}`} role="alert">
                      <span>
                        {m.conflicts.length > 0 && <>{displayCombo(m.combo)} is already used by {m.conflicts.map((c) => commandTitle(c)).join(", ")}. </>}
                        {m.warn}
                      </span>
                      <button className="btn" onClick={() => apply(m)}>{m.conflicts.length ? "Replace" : "Use anyway"}</button>
                      <button className="btn" onClick={() => setMsg(null)}>Cancel</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      {rows.length === 0 && <p className="muted">No shortcuts match "{query}".</p>}
    </>
  );
}


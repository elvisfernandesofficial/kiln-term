import { useEffect, useMemo, useRef, useState } from "react";
import { bindingFor, displayCombo, type Settings } from "./settings";
import { commandTitle, HELP_TOPICS, searchHelp, type HelpTopic } from "./help";

interface Props {
  settings: Settings;
  /** Run a command by id (keyboard action or extra command). The panel closes first. */
  onRun: (command: string) => void;
  onClose: () => void;
}

const SUGGESTIONS = ["How do I split a pane?", "Change the theme", "Save a command", "Connect over SSH"];

/** Offline help: search bundled docs, read the answer, press a button to do it. */
export function HelpPanel({ settings, onRun, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const results = useMemo(() => searchHelp(query), [query]);
  const searching = query.trim().length > 0;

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

  useEffect(() => {
    setOpen(searching && results[0] ? results[0].id : null);
    bodyRef.current?.scrollTo({ top: 0 });
  }, [query, searching, results]);

  const run = (command: string) => {
    onClose();
    onRun(command);
  };

  const card = (t: HelpTopic) => {
    const expanded = open === t.id;
    return (
      <div key={t.id} className={`help-card${expanded ? " open" : ""}`}>
        <button className="help-card-head" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : t.id)}>
          <span>{t.title}</span>
          <span className="help-chevron">{expanded ? "▾" : "▸"}</span>
        </button>
        {expanded && (
          <div className="help-card-body">
            {t.body.split("\n\n").map((p, i) => (
              <p key={i}>{p}</p>
            ))}
            {t.shortcuts && (
              <div className="help-keys">
                {t.shortcuts.map((id) => (
                  <span key={id} className="help-key">
                    {commandTitle(id)} <kbd>{displayCombo(bindingFor(settings, id))}</kbd>
                  </span>
                ))}
              </div>
            )}
            {t.actions && (
              <div className="help-actions">
                {t.actions.map((a) => (
                  <button key={a.command} className="help-run" onClick={() => run(a.command)}>
                    {a.label ?? commandTitle(a.command)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="help-panel" role="dialog" aria-label="Help" onMouseDown={(e) => e.stopPropagation()}>
        <div className="help-head">
          <input
            autoFocus
            className="palette-input"
            placeholder="Ask anything about Kiln, e.g. “how do I split a pane?”"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="help-close" aria-label="Close help" onClick={onClose}>×</button>
        </div>
        <div className="help-body" ref={bodyRef}>
          {!searching && (
            <div className="help-suggest">
              Try:
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => setQuery(s)}>{s}</button>
              ))}
            </div>
          )}
          {searching && results.length === 0 && (
            <div className="palette-empty">
              Nothing matched. Try other words, or browse the topics by clearing the search.
            </div>
          )}
          {searching && results.length > 0 && <div className="help-label">Best answers</div>}
          {(searching ? results : HELP_TOPICS).map(card)}
        </div>
        <div className="help-foot">Works offline. Nothing you type here leaves your computer.</div>
      </div>
    </div>
  );
}

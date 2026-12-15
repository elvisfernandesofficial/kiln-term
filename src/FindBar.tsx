import { useEffect, useRef, useState } from "react";
import { getTerminal } from "./registry";

interface Props {
  paneId: string;
  onClose: () => void;
}

const decorations = {
  matchBackground: "#ffc85766",
  activeMatchBackground: "#ff8a3d",
  matchOverviewRuler: "#ffc857",
  activeMatchColorOverviewRuler: "#ff8a3d",
};

export function FindBar({ paneId, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [regex, setRegex] = useState(false);
  const [status, setStatus] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const find = (forward: boolean, incremental = false) => {
    const h = getTerminal(paneId);
    if (!h) return;
    if (!query) {
      h.search.clearDecorations();
      setStatus("");
      return;
    }
    const opts = { caseSensitive, regex, incremental, decorations };
    const found = forward ? h.search.findNext(query, opts) : h.search.findPrevious(query, opts);
    setStatus(found ? "" : "No results");
  };

  useEffect(() => input.current?.select(), []);
  useEffect(() => {
    find(true, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, caseSensitive, regex]);
  useEffect(() => () => getTerminal(paneId)?.search.clearDecorations(), [paneId]);

  return (
    <div className="findbar">
      <input
        ref={input}
        autoFocus
        placeholder="Find in scrollback"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          else if (e.key === "Enter") find(!e.shiftKey);
        }}
      />
      <button className={caseSensitive ? "on" : ""} title="Match case" onClick={() => setCaseSensitive((v) => !v)}>Aa</button>
      <button className={regex ? "on" : ""} title="Regular expression" onClick={() => setRegex((v) => !v)}>.*</button>
      <button title="Previous (Shift+Enter)" onClick={() => find(false)}>↑</button>
      <button title="Next (Enter)" onClick={() => find(true)}>↓</button>
      <span className="find-status">{status}</span>
      <button title="Close (Esc)" onClick={onClose}>×</button>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { fuzzyFilter } from "./fuzzy";

export interface PaletteItem {
  id: string;
  title: string;
  hint?: string;
  /** `runNow` is true for the "run immediately" variant (Ctrl/Cmd+Enter). */
  run: (runNow: boolean) => void;
}

interface Props {
  items: PaletteItem[];
  placeholder: string;
  onClose: () => void;
}

export function CommandPalette({ items, placeholder, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const results = useMemo(() => fuzzyFilter(items, query, (i) => i.title, 60), [items, query]);

  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    listRef.current?.children[index]?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const choose = (item: PaletteItem | undefined, runNow: boolean) => {
    if (!item) return;
    onClose();
    item.run(runNow);
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          className="palette-input"
          placeholder={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); choose(results[index], e.ctrlKey || e.metaKey); }
          }}
        />
        <div className="palette-list" ref={listRef}>
          {results.length === 0 && <div className="palette-empty">No matches</div>}
          {results.map((r, i) => (
            <div
              key={r.id}
              className={`palette-item${i === index ? " selected" : ""}`}
              onMouseMove={() => setIndex(i)}
              onClick={() => choose(r, false)}
            >
              <span className="palette-title">{r.title}</span>
              {r.hint && <span className="palette-hint">{r.hint}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

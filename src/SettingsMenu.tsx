import { useEffect, useMemo, useRef, useState } from "react";
import type { PaletteItem } from "./CommandPalette";
import { CATEGORIES, categoryOf, type Category } from "./categories";
import { fuzzyFilter } from "./fuzzy";

interface Props {
  /** Every palette command. The menu shows the same list, grouped. */
  items: PaletteItem[];
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onClose: () => void;
}

/** The cogwheel menu: every Ctrl+K command, grouped, each runnable by click. */
export function SettingsMenu({ items, onOpenSettings, onOpenShortcuts, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<Category>>(new Set());
  const ref = useRef<HTMLDivElement>(null);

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

  const groups = useMemo(() => {
    const by = new Map<Category, PaletteItem[]>();
    for (const it of items) {
      const c = categoryOf(it.id);
      by.set(c, [...(by.get(c) ?? []), it]);
    }
    return CATEGORIES.filter((c) => by.has(c)).map((c) => ({ category: c, items: by.get(c)! }));
  }, [items]);

  const searching = query.trim() !== "";
  const results = useMemo(() => (searching ? fuzzyFilter(items, query, (i) => i.title, 40) : []), [items, query, searching]);

  const run = (fn: () => void) => {
    onClose();
    fn();
  };
  const toggle = (c: Category) =>
    setOpen((prev) => {
      const n = new Set(prev);
      n.has(c) ? n.delete(c) : n.add(c);
      return n;
    });

  return (
    <div className="overlay clear" onMouseDown={onClose}>
      <div className="settings-menu" ref={ref} role="menu" aria-label="Settings menu" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          className="settings-menu-search"
          placeholder="Search all commands…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) run(() => results[0].run(false));
          }}
        />
        <div className="settings-menu-list">
          {!searching && (
            <>
              <button className="menu-item" role="menuitem" onClick={() => run(onOpenSettings)}>Settings…</button>
              <button className="menu-item" role="menuitem" onClick={() => run(onOpenShortcuts)}>Keyboard shortcuts…</button>
              <div className="menu-sep" />
              <div className="menu-label">All commands (same as Ctrl+K)</div>
              {groups.map((g) => (
                <div key={g.category}>
                  <button className="menu-group" aria-expanded={open.has(g.category)} onClick={() => toggle(g.category)}>
                    <span className="menu-chevron">{open.has(g.category) ? "▾" : "▸"}</span>
                    {g.category}
                    <span className="menu-count">{g.items.length}</span>
                  </button>
                  {open.has(g.category) &&
                    g.items.map((it) => (
                      <button key={it.id} className="menu-item sub" role="menuitem" onClick={() => run(() => it.run(false))}>
                        <span>{it.title}</span>
                        {it.hint && <span className="menu-hint">{it.hint}</span>}
                      </button>
                    ))}
                </div>
              ))}
            </>
          )}
          {searching && results.length === 0 && <div className="palette-empty">No matches</div>}
          {searching &&
            results.map((it) => (
              <button key={it.id} className="menu-item" role="menuitem" onClick={() => run(() => it.run(false))}>
                <span>{it.title}</span>
                <span className="menu-hint">{categoryOf(it.id)}{it.hint ? ` · ${it.hint}` : ""}</span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}

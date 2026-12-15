import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { COLORS } from "./colors";

export type MenuItem =
  | { kind: "item"; label: string; danger?: boolean; disabled?: boolean; run: () => void }
  | { kind: "separator" }
  | { kind: "label"; text: string }
  | { kind: "colors"; current?: string; onPick: (color?: string) => void };

export interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
}

interface Props extends MenuState {
  onClose: () => void;
}

/** Small right-click menu; closes on outside click, Escape, blur or scroll. */
export function ContextMenu({ x, y, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)),
      y: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)),
    });
  }, [x, y]);

  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("mousedown", down, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", down, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="context-menu"
      style={{ left: pos.x, top: pos.y }}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((it, i) => {
        if (it.kind === "separator") return <div key={i} className="menu-sep" />;
        if (it.kind === "label") return <div key={i} className="menu-label">{it.text}</div>;
        if (it.kind === "colors")
          return (
            <div key={i} className="menu-colors" role="group" aria-label="Color">
              <button
                className={`swatch none${!it.current ? " on" : ""}`}
                title="No colour"
                onClick={() => { it.onPick(undefined); onClose(); }}
              />
              {COLORS.map((c) => (
                <button
                  key={c.id}
                  className={`swatch${it.current === c.id ? " on" : ""}`}
                  style={{ background: c.hex }}
                  title={c.name}
                  onClick={() => { it.onPick(c.id); onClose(); }}
                />
              ))}
            </div>
          );
        return (
          <button
            key={i}
            role="menuitem"
            className={`menu-item${it.danger ? " danger" : ""}`}
            disabled={it.disabled}
            onClick={() => { onClose(); it.run(); }}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

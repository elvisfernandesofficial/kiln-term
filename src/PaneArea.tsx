import { useRef } from "react";
import { computeLayout, leaves, type DividerLayout, type PaneNode } from "./panes";
import { TerminalView } from "./TerminalView";

interface Props {
  root: PaneNode;
  focusedPane: string;
  themeId: string;
  fontSize: number;
  /** Shell for panes that have none of their own. */
  defaultShell?: string;
  isAppShortcut: (e: KeyboardEvent) => boolean;
  /** Whether this tab is on screen. */
  active: boolean;
  onFocusPane: (id: string) => void;
  onCwd: (paneId: string, cwd: string) => void;
  onResize: (splitId: string, ratio: number) => void;
}

const pct = (n: number) => `${n * 100}%`;

/**
 * Lays out a tab's panes. Panes are rendered as a flat list of absolutely
 * positioned terminals (keyed by pane id) so that splitting or closing a pane
 * never remounts, and therefore never restarts, the other shells.
 */
export function PaneArea({ root, focusedPane, themeId, fontSize, defaultShell, isAppShortcut, active, onFocusPane, onCwd, onResize }: Props) {
  const area = useRef<HTMLDivElement>(null);
  const layout = computeLayout(root);
  const all = leaves(root);
  const multi = all.length > 1;

  const startDrag = (e: React.PointerEvent, d: DividerLayout) => {
    e.preventDefault();
    const box = area.current!.getBoundingClientRect();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const row = d.dir === "row";
      const pos = row ? (ev.clientX - box.left) / box.width : (ev.clientY - box.top) / box.height;
      const start = row ? d.parent.x : d.parent.y;
      const size = row ? d.parent.w : d.parent.h;
      onResize(d.splitId, (pos - start) / size);
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };

  return (
    <div className="pane-area" ref={area}>
      {all.map((l) => {
        const r = layout.panes.get(l.id)!;
        return (
          <div
            key={l.id}
            className={`pane${multi && l.id === focusedPane ? " pane-focused" : ""}`}
            style={{ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) }}
          >
            <TerminalView
              paneId={l.id}
              themeId={themeId}
              fontSize={fontSize}
              isAppShortcut={isAppShortcut}
              shell={l.shell ?? defaultShell}
              cwd={l.cwd}
              active={active}
              focused={l.id === focusedPane}
              onFocusPane={() => onFocusPane(l.id)}
              onCwd={(cwd) => onCwd(l.id, cwd)}
            />
          </div>
        );
      })}
      {layout.dividers.map((d) => (
        <div
          key={d.splitId}
          className={`pane-divider pane-divider-${d.dir}`}
          style={
            d.dir === "row"
              ? { left: pct(d.rect.x), top: pct(d.rect.y), height: pct(d.rect.h) }
              : { left: pct(d.rect.x), top: pct(d.rect.y), width: pct(d.rect.w) }
          }
          onPointerDown={(e) => startDrag(e, d)}
          role="separator"
          aria-orientation={d.dir === "row" ? "vertical" : "horizontal"}
        />
      ))}
    </div>
  );
}

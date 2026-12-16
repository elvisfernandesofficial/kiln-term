import { useRef } from "react";
import type { MenuItem } from "./ContextMenu";
import { computeLayout, leaves, type DividerLayout, type PaneNode } from "./panes";
import { TerminalView } from "./TerminalView";
import { ApiView } from "./ApiView";
import type { ApiPane } from "./api";
import { startupSummary } from "./startup";
import { artCssUrl, effectiveArt } from "./art";
import { getTheme } from "./themes";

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
  onSplit: (paneId: string, dir: "row" | "column") => void;
  onClosePane: (paneId: string) => void;
  openMenu: (e: React.MouseEvent, items: MenuItem[]) => void;
  /** False while this workspace's startup commands are blocked. */
  startupTrusted: boolean;
  /** Panes that were loaded from saved state at launch. */
  restored: ReadonlySet<string>;
  startupOnRestore: boolean;
  onEditStartup: (paneId: string) => void;
  onRunStartup: (paneId: string) => void;
  /** Line-art background of the workspace (panes may override it). */
  workspaceArt?: string;
  artOpacity: number;
  /** A folder this workspace is working in (for finding an OpenAPI file). */
  folder?: string;
  onPickArt: (paneId: string) => void;
  /** An API pane changed its saved data. */
  onApiChange: (paneId: string, api: ApiPane) => void;
}

const pct = (n: number) => `${n * 100}%`;

/**
 * Lays out a tab's panes. Panes are rendered as a flat list of absolutely
 * positioned terminals (keyed by pane id) so that splitting or closing a pane
 * never remounts, and therefore never restarts, the other shells.
 */
export function PaneArea({ root, focusedPane, themeId, fontSize, defaultShell, isAppShortcut, active, onFocusPane, onCwd, onResize, onSplit, onClosePane, openMenu, startupTrusted, restored, startupOnRestore, onEditStartup, onRunStartup, workspaceArt, artOpacity, onPickArt, onApiChange, folder }: Props) {
  const accent = getTheme(themeId).ui.accent;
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
        const art = effectiveArt(l.art, workspaceArt);
        const artUrl = art ? artCssUrl(art, accent) : undefined;
        return (
          <div
            key={l.id}
            className={`pane${multi && l.id === focusedPane ? " pane-focused" : ""}`}
            style={{ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) }}
            onContextMenu={(e) => {
              // Right-click inside the API client's own fields keeps the system menu (copy, paste).
              if (l.api) {
                const t = e.target as HTMLElement;
                if (t.closest("input, textarea, pre")) return;
              }
              openMenu(e, [
                { kind: "item", label: "Split right", run: () => onSplit(l.id, "row") },
                { kind: "item", label: "Split down", run: () => onSplit(l.id, "column") },
                { kind: "separator" },
                ...(l.api
                  ? []
                  : [
                      { kind: "item", label: "Background…", run: () => onPickArt(l.id) } as MenuItem,
                      { kind: "item", label: l.startup ? "Edit startup command…" : "Set startup command…", run: () => onEditStartup(l.id) } as MenuItem,
                      ...(l.startup ? [{ kind: "item", label: "Run startup command now", disabled: !startupTrusted, run: () => onRunStartup(l.id) } as MenuItem] : []),
                      { kind: "separator" } as MenuItem,
                    ]),
                { kind: "item", label: "Close pane", danger: true, disabled: !multi, run: () => onClosePane(l.id) },
              ]);
            }}
          >
            {multi && (
              <div className="pane-actions">
                <button className="pane-btn" title="Split right (Ctrl+Shift+D)" aria-label="Split pane right" onClick={() => onSplit(l.id, "row")}>⇥</button>
                <button className="pane-btn" title="Split down (Ctrl+Shift+E)" aria-label="Split pane down" onClick={() => onSplit(l.id, "column")}>⤓</button>
                <button className="pane-btn pane-btn-close" title="Close pane (Ctrl+Shift+X)" aria-label="Close pane" onClick={() => onClosePane(l.id)}>×</button>
              </div>
            )}
            {!l.api && l.startup && (
              <button
                className={`pane-startup${startupTrusted ? "" : " blocked"}`}
                title={`${startupTrusted ? "Startup command" : "Startup command (blocked, not allowed yet)"}: ${startupSummary(l.startup)}\nClick to edit`}
                aria-label="Startup command"
                onClick={() => onEditStartup(l.id)}
              >
                {startupTrusted ? "⚡" : "⚠"}
              </button>
            )}
            {!l.api && artUrl && <div className="pane-art" aria-hidden="true" style={{ backgroundImage: artUrl, opacity: artOpacity }} />}
            {l.api ? (
              <ApiView api={l.api} onChange={(api) => onApiChange(l.id, api)} onFocusPane={() => onFocusPane(l.id)} folder={folder} />
            ) : (
            <TerminalView
              paneId={l.id}
              themeId={themeId}
              fontSize={fontSize}
              isAppShortcut={isAppShortcut}
              shell={l.shell ?? defaultShell}
              ssh={l.ssh}
              cwd={l.cwd}
              currentCwd={l.cwd}
              startup={l.startup}
              startupTrusted={startupTrusted}
              restored={restored.has(l.id)}
              startupOnRestore={startupOnRestore}
              active={active}
              focused={l.id === focusedPane}
              onFocusPane={() => onFocusPane(l.id)}
              onCwd={(cwd) => onCwd(l.id, cwd)}
            />
            )}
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

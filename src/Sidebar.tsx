import { useState } from "react";
import type { Action, Workspace } from "./state";
import { EditableText } from "./EditableText";
import { colorHex } from "./colors";
import type { MenuItem } from "./ContextMenu";
import { leaves } from "./panes";
import { Icon } from "./icons";
import { artCssUrl } from "./art";
import { getTheme } from "./themes";

interface Props {
  workspaces: Workspace[];
  activeId: string;
  dispatch: (a: Action) => void;
  renaming: string | null;
  setRenaming: (id: string | null) => void;
  openMenu: (e: React.MouseEvent, items: MenuItem[]) => void;
  onExport: (id: string) => void;
  onImport: () => void;
  onReviewStartup: (id: string) => void;
  pickIcon: (target: { kind: "workspace"; id: string }) => void;
  pickArt: (target: { kind: "workspace"; id: string }) => void;
  themeId: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const hasStartup = (w: Workspace) => w.tabs.some((t) => leaves(t.root).some((l) => l.startup));

export function Sidebar({ workspaces, activeId, dispatch, renaming, setRenaming, openMenu, onExport, onImport, onReviewStartup, pickIcon, pickArt, themeId, collapsed, onToggleCollapse }: Props) {
  const accent = getTheme(themeId).ui.accent;
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  return (
    <aside className={`sidebar${collapsed ? " collapsed" : ""}`}>
      <div className="sidebar-head">
        {!collapsed && <div className="sidebar-title">Workspaces</div>}
        <button
          className="sidebar-collapse"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar to icons"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar to icons"}
          onClick={onToggleCollapse}
        >
          {collapsed ? "»" : "«"}
        </button>
      </div>
      <div className="workspace-list">
        {workspaces.map((w, i) => (
          <div
            key={w.id}
            className={`workspace-item${w.id === activeId ? " active" : ""}`}
            title={collapsed ? `${w.name} (${w.tabs.length} ${w.tabs.length === 1 ? "tab" : "tabs"})` : undefined}
            draggable={renaming !== w.id}
            onDragStart={() => setDragFrom(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragFrom !== null) dispatch({ type: "workspace/reorder", from: dragFrom, to: i });
              setDragFrom(null);
            }}
            onClick={() => dispatch({ type: "workspace/switch", id: w.id })}
            onDoubleClick={() => setRenaming(w.id)}
            onMouseLeave={() => confirmDelete === w.id && setConfirmDelete(null)}
            style={
              (w.color || w.art
                ? { ...(w.color ? { "--ws-color": colorHex(w.color) } : {}), ...(w.art ? { "--ws-art": artCssUrl(w.art, accent) } : {}) }
                : undefined) as React.CSSProperties | undefined
            }
            data-art={w.art}
            data-color={w.color}
            onContextMenu={(e) =>
              openMenu(e, [
                { kind: "item", label: "Rename", run: () => setRenaming(w.id) },
                { kind: "item", label: "Icon…", run: () => pickIcon({ kind: "workspace", id: w.id }) },
                { kind: "item", label: "Background…", run: () => pickArt({ kind: "workspace", id: w.id }) },
                { kind: "item", label: "Duplicate", run: () => dispatch({ type: "workspace/duplicate", id: w.id }) },
                { kind: "separator" },
                { kind: "item", label: "Export workspace…", run: () => onExport(w.id) },
                { kind: "item", label: "Import workspace…", run: onImport },
                ...(hasStartup(w) ? [{ kind: "item", label: w.startupUntrusted ? "Review blocked startup commands…" : "Review startup commands…", run: () => onReviewStartup(w.id) } as MenuItem] : []),
                { kind: "separator" },
                { kind: "colors", current: w.color, onPick: (color) => dispatch({ type: "workspace/color", id: w.id, color }) },
                { kind: "separator" },
                { kind: "item", label: "Delete", danger: true, run: () => dispatch({ type: "workspace/delete", id: w.id }) },
              ])
            }
          >
            {collapsed ? (
              <span className="rail-icon">
                {w.icon ? <Icon id={w.icon} size={18} className="item-icon" /> : <span className="rail-letter">{(Array.from(w.name.trim())[0] ?? "?").toUpperCase()}</span>}
                {hasStartup(w) && <span className={`rail-flag${w.startupUntrusted ? " blocked" : ""}`} />}
              </span>
            ) : (
              <>
            {w.color && <span className="color-dot" />}
            {w.icon && <Icon id={w.icon} size={14} className="item-icon" />}
            <EditableText
              value={w.name}
              editing={renaming === w.id}
              onCommit={(name) => {
                dispatch({ type: "workspace/rename", id: w.id, name });
                setRenaming(null);
              }}
              onCancel={() => setRenaming(null)}
            />
            {hasStartup(w) && (
              <span
                className={`startup-flag${w.startupUntrusted ? " blocked" : ""}`}
                title={w.startupUntrusted ? "Has startup commands that are blocked" : "Has startup commands"}
              >
                {w.startupUntrusted ? "⚠" : "⚡"}
              </span>
            )}
            <span className="count">{w.tabs.length}</span>
            <span className="item-actions">
              <button title="Rename" onClick={(e) => { e.stopPropagation(); setRenaming(w.id); }}>✎</button>
              <button
                title="Duplicate"
                onClick={(e) => { e.stopPropagation(); dispatch({ type: "workspace/duplicate", id: w.id }); }}
              >
                ⧉
              </button>
              <button
                className={confirmDelete === w.id ? "danger" : ""}
                title={confirmDelete === w.id ? "Click again to delete" : "Delete"}
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirmDelete === w.id) {
                    setConfirmDelete(null);
                    dispatch({ type: "workspace/delete", id: w.id });
                  } else setConfirmDelete(w.id);
                }}
              >
                {confirmDelete === w.id ? "Delete?" : "✕"}
              </button>
            </span>
              </>
            )}
          </div>
        ))}
      </div>
      <button className="new-workspace" title="New workspace" aria-label="New workspace" onClick={() => dispatch({ type: "workspace/create" })}>
        {collapsed ? "+" : "+ New workspace"}
      </button>
      {!collapsed && (
        <button className="new-workspace" onClick={onImport}>
          Import workspace…
        </button>
      )}
    </aside>
  );
}

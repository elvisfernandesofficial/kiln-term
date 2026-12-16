import { useState } from "react";
import type { Action, Tab } from "./state";
import { EditableText } from "./EditableText";
import { colorHex } from "./colors";
import type { MenuItem } from "./ContextMenu";
import { shellName, type ShellInfo } from "./shells";
import { findLeaf, leaves } from "./panes";
import { Icon } from "./icons";
import type { SshProfile } from "./ssh";

interface Props {
  tabs: Tab[];
  activeId: string;
  dispatch: (a: Action) => void;
  renaming: string | null;
  setRenaming: (id: string | null) => void;
  openMenu: (e: React.MouseEvent, items: MenuItem[]) => void;
  shells: ShellInfo[];
  sshProfiles: SshProfile[];
  onConnectSsh: (p: SshProfile) => void;
  onManageSsh: () => void;
  /** The workspace's startup commands are blocked. */
  startupBlocked: boolean;
  onEditStartup: (paneId: string) => void;
  pickIcon: (target: { kind: "tab"; id: string }) => void;
}

export function TabBar({ tabs, activeId, dispatch, renaming, setRenaming, openMenu, shells, sshProfiles, onConnectSsh, onManageSsh, startupBlocked, onEditStartup, pickIcon }: Props) {
  const newWith = (cwd?: string): MenuItem[] => [
    ...(shells.length < 2
      ? []
      : [
          { kind: "label", text: "New terminal with" } as MenuItem,
          ...shells.map((s): MenuItem => ({ kind: "item", label: s.name, run: () => dispatch({ type: "tab/add", shell: s.id, cwd }) })),
        ]),
    ...(sshProfiles.length === 0
      ? []
      : [
          ...(shells.length < 2 ? [] : [{ kind: "separator" } as MenuItem]),
          { kind: "label", text: "SSH" } as MenuItem,
          ...sshProfiles.map((p): MenuItem => ({ kind: "item", label: p.name, run: () => onConnectSsh(p) })),
        ]),
    ...(shells.length < 2 && sshProfiles.length === 0 ? [] : [{ kind: "separator" } as MenuItem, { kind: "item", label: "SSH profiles…", run: onManageSsh } as MenuItem]),
  ];
  const hasMenu = shells.length > 1 || sshProfiles.length > 0;
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  return (
    <div className="tabbar">
      {tabs.map((t, i) => (
        <div
          key={t.id}
          className={`tab${t.id === activeId ? " active" : ""}`}
          draggable={renaming !== t.id}
          onDragStart={() => setDragFrom(i)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (dragFrom !== null) dispatch({ type: "tab/reorder", from: dragFrom, to: i });
            setDragFrom(null);
          }}
          onClick={() => dispatch({ type: "tab/select", id: t.id })}
          onDoubleClick={() => setRenaming(t.id)}
          onAuxClick={(e) => e.button === 1 && dispatch({ type: "tab/close", id: t.id })}
          style={t.color ? ({ "--tab-color": colorHex(t.color) } as React.CSSProperties) : undefined}
          data-color={t.color}
          title={[shellName(shells, findLeaf(t.root, t.focusedPane)?.shell), t.cwd].filter(Boolean).join(" · ") || undefined}
          onContextMenu={(e) =>
            openMenu(e, [
              { kind: "item", label: "Rename", run: () => setRenaming(t.id) },
              { kind: "item", label: "Icon…", run: () => pickIcon({ kind: "tab", id: t.id }) },
              { kind: "item", label: "Duplicate", run: () => dispatch({ type: "tab/duplicate", id: t.id }) },
              { kind: "item", label: findLeaf(t.root, t.focusedPane)?.startup ? "Edit startup command…" : "Set startup command…", run: () => onEditStartup(t.focusedPane) },
              ...(hasMenu ? [{ kind: "separator" } as MenuItem, ...newWith(t.cwd)] : []),
              { kind: "separator" },
              { kind: "colors", current: t.color, onPick: (color) => dispatch({ type: "tab/color", id: t.id, color }) },
              { kind: "separator" },
              { kind: "item", label: "Close", run: () => dispatch({ type: "tab/close", id: t.id }) },
              { kind: "item", label: "Close others", disabled: tabs.length < 2, run: () => dispatch({ type: "tab/closeOthers", id: t.id }) },
            ])
          }
        >
          {t.icon && <Icon id={t.icon} size={14} className="item-icon" />}
          {leaves(t.root).some((l) => l.startup) && (
            <span className={`startup-flag${startupBlocked ? " blocked" : ""}`} title={startupBlocked ? "Startup commands are blocked" : "Has startup commands"}>
              {startupBlocked ? "⚠" : "⚡"}
            </span>
          )}
          <EditableText
            value={t.title}
            editing={renaming === t.id}
            onCommit={(title) => {
              dispatch({ type: "tab/rename", id: t.id, title });
              setRenaming(null);
            }}
            onCancel={() => setRenaming(null)}
          />
          <button
            className="tab-close"
            title="Close tab"
            onClick={(e) => { e.stopPropagation(); dispatch({ type: "tab/close", id: t.id }); }}
          >
            ×
          </button>
        </div>
      ))}
      <button
        className="tab-add"
        title="New tab (Ctrl+Shift+T)"
        onClick={() => dispatch({ type: "tab/add" })}
        onContextMenu={(e) => hasMenu && openMenu(e, newWith())}
      >
        +
      </button>
      {hasMenu && (
        <button className="tab-add-shell" title="New terminal with…" onClick={(e) => openMenu(e, newWith())}>
          ▾
        </button>
      )}
    </div>
  );
}

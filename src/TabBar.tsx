import { useRef, useState } from "react";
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
  // Pointer-based drag (not HTML5 drag and drop, which the Tauri webview swallows on Windows).
  const barRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; x0: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState<{ id: string; over: number } | null>(null);
  const suppressClick = useRef(false);

  const overIndex = (x: number): number => {
    const els = Array.from(barRef.current?.querySelectorAll<HTMLElement>(".tab") ?? []);
    for (let i = 0; i < els.length; i++) {
      const r = els[i].getBoundingClientRect();
      if (x < r.left + r.width / 2) return i;
    }
    return Math.max(0, els.length - 1);
  };
  const onPointerDown = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0 || renaming === id || (e.target as HTMLElement).closest(".tab-close")) return;
    drag.current = { id, x0: e.clientX, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x0) < 5) return;
      d.moved = true;
      barRef.current?.setPointerCapture(e.pointerId);
    }
    setDragging({ id: d.id, over: overIndex(e.clientX) });
  };
  const endDrag = (e: React.PointerEvent, commit: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    barRef.current?.releasePointerCapture?.(e.pointerId);
    setDragging(null);
    const from = tabs.findIndex((t) => t.id === d.id);
    const to = overIndex(e.clientX);
    if (commit && from >= 0 && to !== from) dispatch({ type: "tab/reorder", from, to });
  };

  return (
    <div className="tabbar" ref={barRef} onPointerMove={onPointerMove} onPointerUp={(e) => endDrag(e, true)} onPointerCancel={(e) => endDrag(e, false)}>
      {tabs.map((t, i) => (
        <div
          key={t.id}
          className={`tab${t.id === activeId ? " active" : ""}${dragging?.id === t.id ? " dragging" : ""}${dragging && dragging.id !== t.id && dragging.over === i ? (tabs.findIndex((x) => x.id === dragging.id) < i ? " drop-after" : " drop-before") : ""}`}
          onPointerDown={(e) => onPointerDown(e, t.id)}
          onClick={() => !suppressClick.current && dispatch({ type: "tab/select", id: t.id })}
          onDoubleClick={() => setRenaming(t.id)}
          onAuxClick={(e) => e.button === 1 && dispatch({ type: "tab/close", id: t.id })}
          style={t.color ? ({ "--tab-color": colorHex(t.color) } as React.CSSProperties) : undefined}
          data-color={t.color}
          title={[shellName(shells, findLeaf(t.root, t.focusedPane)?.shell), t.cwd].filter(Boolean).join(" · ") || undefined}
          onContextMenu={(e) =>
            openMenu(e, [
              { kind: "item", label: "Rename", run: () => setRenaming(t.id) },
              { kind: "item", label: "Icon…", run: () => pickIcon({ kind: "tab", id: t.id }) },
              { kind: "item", label: "Move left", disabled: i === 0, run: () => dispatch({ type: "tab/move", id: t.id, delta: -1 }) },
              { kind: "item", label: "Move right", disabled: i === tabs.length - 1, run: () => dispatch({ type: "tab/move", id: t.id, delta: 1 }) },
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

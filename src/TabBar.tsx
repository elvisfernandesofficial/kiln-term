import { useLayoutEffect, useRef, useState } from "react";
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
  onNewApi: () => void;
  onManageSsh: () => void;
  /** The workspace's startup commands are blocked. */
  startupBlocked: boolean;
  onEditStartup: (paneId: string) => void;
  pickIcon: (target: { kind: "tab"; id: string }) => void;
  onHelp: () => void;
  onSettingsMenu: () => void;
}

export function TabBar({ tabs, activeId, dispatch, renaming, setRenaming, openMenu, shells, sshProfiles, onConnectSsh, onNewApi, onManageSsh, startupBlocked, onEditStartup, pickIcon, onHelp, onSettingsMenu }: Props) {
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
    ...(shells.length < 2 && sshProfiles.length === 0 ? [] : [{ kind: "separator" } as MenuItem, { kind: "item", label: "SSH profiles…", run: onManageSsh } as MenuItem, { kind: "separator" } as MenuItem]),
    { kind: "item", label: "New API client tab", run: onNewApi },
  ];
  const hasMenu = true;
  // Pointer-based drag (not HTML5 drag and drop, which the Tauri webview swallows on Windows).
  // The dragged tab follows the pointer; the others slide aside with a CSS transition.
  const barRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; x0: number; moved: boolean; from: number; lefts: number[]; widths: number[]; scroll0: number } | null>(null);
  const [dragging, setDragging] = useState<{ id: string; from: number; over: number; dx: number; w: number } | null>(null);
  const suppressClick = useRef(false);
  const settle = useRef<{ id: string; left: number } | null>(null);

  // After a drop the tab snaps to its new slot; animate it from where the pointer left it.
  useLayoutEffect(() => {
    const st = settle.current;
    settle.current = null;
    if (!st) return;
    const el = barRef.current?.querySelector<HTMLElement>(`[data-tab-id="${st.id}"]`);
    if (!el) return;
    const delta = st.left - el.getBoundingClientRect().left;
    if (!delta) return;
    el.style.transition = "none";
    el.style.transform = `translateX(${delta}px)`;
    el.getBoundingClientRect();
    el.style.transition = "transform 150ms ease";
    el.style.transform = "";
    setTimeout(() => (el.style.transition = ""), 170);
  }, [tabs]);

  const onPointerDown = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0 || renaming === id || (e.target as HTMLElement).closest(".tab-close")) return;
    const els = Array.from(barRef.current?.querySelectorAll<HTMLElement>(".tab") ?? []);
    drag.current = {
      id, x0: e.clientX, moved: false, from: tabs.findIndex((t) => t.id === id),
      lefts: els.map((el) => el.offsetLeft), widths: els.map((el) => el.offsetWidth), scroll0: barRef.current?.scrollLeft ?? 0,
    };
  };
  const slotFor = (d: NonNullable<typeof drag.current>, dx: number): number => {
    const centre = d.lefts[d.from] + dx + d.widths[d.from] / 2;
    let over = 0;
    d.lefts.forEach((l, i) => { if (i !== d.from && l + d.widths[i] / 2 < centre) over++; });
    return over;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x0) < 5) return;
      d.moved = true;
      barRef.current?.setPointerCapture(e.pointerId);
    }
    const last = d.lefts.length - 1;
    const dx = Math.max(-d.lefts[d.from], Math.min(d.lefts[last] + d.widths[last] - d.lefts[d.from] - d.widths[d.from], e.clientX - d.x0));
    setDragging({ id: d.id, from: d.from, over: slotFor(d, dx), dx, w: d.widths[d.from] });
  };
  const endDrag = (commit: boolean) => {
    const d = drag.current;
    drag.current = null;
    const cur = dragging;
    setDragging(null);
    if (!d?.moved) return;
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    if (!commit || !cur) return;
    const el = barRef.current?.querySelector<HTMLElement>(`[data-tab-id="${d.id}"]`);
    if (el && cur.over !== cur.from) {
      settle.current = { id: d.id, left: el.getBoundingClientRect().left };
      dispatch({ type: "tab/reorder", from: cur.from, to: cur.over });
    }
  };

  const dragStyle = (id: string, i: number): React.CSSProperties => {
    if (!dragging) return {};
    if (id === dragging.id) return { transform: `translateX(${dragging.dx}px)`, transition: "none", zIndex: 2, position: "relative" };
    const { from, over, w } = dragging;
    if (from < over && i > from && i <= over) return { transform: `translateX(${-w}px)` };
    if (from > over && i >= over && i < from) return { transform: `translateX(${w}px)` };
    return {};
  };

  return (
    <div className="tabbar" ref={barRef} onPointerMove={onPointerMove} onPointerUp={() => endDrag(true)} onPointerCancel={() => endDrag(false)}>
      {tabs.map((t, i) => (
        <div
          key={t.id}
          className={`tab${t.id === activeId ? " active" : ""}${dragging?.id === t.id ? " dragging" : ""}${dragging ? " in-drag" : ""}`}
          data-tab-id={t.id}
          onPointerDown={(e) => onPointerDown(e, t.id)}
          onClick={() => !suppressClick.current && dispatch({ type: "tab/select", id: t.id })}
          onDoubleClick={() => setRenaming(t.id)}
          onAuxClick={(e) => e.button === 1 && dispatch({ type: "tab/close", id: t.id })}
          style={{ ...(t.color ? ({ "--tab-color": colorHex(t.color) } as React.CSSProperties) : {}), ...dragStyle(t.id, i) }}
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
      <div className="tab-tools">
      <button className="tab-gear" title="Settings and all commands" aria-label="Settings menu" onClick={onSettingsMenu}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
      <button className="tab-help" title="Help (search how to do anything)" aria-label="Help" onClick={onHelp}>
        ?
      </button>
      </div>
    </div>
  );
}

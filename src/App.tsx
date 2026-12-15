import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { TerminalView } from "./TerminalView";
import { Sidebar } from "./Sidebar";
import { TabBar } from "./TabBar";
import { CommandPalette, type PaletteItem } from "./CommandPalette";
import { FindBar } from "./FindBar";
import { SettingsModal } from "./SettingsModal";
import { reducer, type AppState } from "./state";
import { loadState, saveState } from "./storage";
import { ACTIONS, actionForEvent, bindingFor, displayCombo } from "./settings";
import { applyUiTheme, getTheme, themes } from "./themes";
import { getTerminal } from "./registry";

type Overlay = "palette" | "history" | "settings" | null;

export default function App() {
  const [initial, setInitial] = useState<AppState | null>(null);
  useEffect(() => {
    void loadState().then(setInitial);
  }, []);
  if (!initial) return <div className="app" />;
  return <Main initial={initial} />;
}

function Main({ initial }: { initial: AppState }) {
  const [state, dispatch] = useReducer(reducer, initial);
  // Workspaces are launched lazily: their shells start the first time they are
  // opened and keep running in the background when you switch away.
  const [launched, setLaunched] = useState<Set<string>>(() => new Set([initial.activeWorkspaceId]));
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const latest = useRef(state);
  latest.current = state;

  const { settings } = state;
  const active = state.workspaces.find((w) => w.id === state.activeWorkspaceId)!;
  const activeTabId = active.activeTabId;

  useEffect(() => {
    setLaunched((s) => (s.has(state.activeWorkspaceId) ? s : new Set(s).add(state.activeWorkspaceId)));
  }, [state.activeWorkspaceId]);

  useEffect(() => applyUiTheme(getTheme(settings.themeId)), [settings.themeId]);

  useEffect(() => {
    const t = setTimeout(() => void saveState(state).catch((e) => console.error("save failed", e)), 300);
    return () => clearTimeout(t);
  }, [state]);

  useEffect(() => {
    const flush = () => void saveState(latest.current).catch(() => {});
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, []);

  const focusTerminal = useCallback(() => {
    requestAnimationFrame(() => getTerminal(latest.current.workspaces.find((w) => w.id === latest.current.activeWorkspaceId)!.activeTabId)?.term.focus());
  }, []);

  const closeOverlay = useCallback(() => {
    setOverlay(null);
    focusTerminal();
  }, [focusTerminal]);

  const runAction = useCallback(
    (id: string) => {
      const s = latest.current;
      const ws = s.workspaces.find((w) => w.id === s.activeWorkspaceId)!;
      const cycle = <T extends { id: string }>(list: T[], current: string, step: number) =>
        list[(list.findIndex((x) => x.id === current) + step + list.length) % list.length];
      switch (id) {
        case "palette.open": setOverlay("palette"); break;
        case "tab.new": dispatch({ type: "tab/add" }); break;
        case "tab.close": dispatch({ type: "tab/close", id: ws.activeTabId }); break;
        case "tab.next": dispatch({ type: "tab/select", id: cycle(ws.tabs, ws.activeTabId, 1).id }); break;
        case "tab.prev": dispatch({ type: "tab/select", id: cycle(ws.tabs, ws.activeTabId, -1).id }); break;
        case "workspace.new": dispatch({ type: "workspace/create" }); break;
        case "workspace.next": dispatch({ type: "workspace/switch", id: cycle(s.workspaces, ws.id, 1).id }); break;
        case "workspace.prev": dispatch({ type: "workspace/switch", id: cycle(s.workspaces, ws.id, -1).id }); break;
        case "find.open": setFindOpen(true); break;
        case "history.open":
          void invoke<string[]>("history_load", { limit: 5000 }).then(setHistory).catch(() => setHistory([]));
          setOverlay("history");
          break;
        case "font.increase": dispatch({ type: "settings/update", patch: { fontSize: s.settings.fontSize + 1 } }); break;
        case "font.decrease": dispatch({ type: "settings/update", patch: { fontSize: s.settings.fontSize - 1 } }); break;
        case "settings.open": setOverlay("settings"); break;
        case "sidebar.toggle": dispatch({ type: "settings/update", patch: { sidebarVisible: !s.settings.sidebarVisible } }); break;
      }
    },
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = actionForEvent(latest.current.settings, e);
      if (!action) return;
      e.preventDefault();
      runAction(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [runAction]);

  const isAppShortcut = useCallback((e: KeyboardEvent) => actionForEvent(latest.current.settings, e) !== null, []);

  const paletteItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = ACTIONS.filter((a) => a.id !== "palette.open").map((a) => ({
      id: a.id,
      title: a.title,
      hint: displayCombo(bindingFor(settings, a.id)),
      run: () => runAction(a.id),
    }));
    items.push({ id: "ws.duplicate", title: "Duplicate current workspace", run: () => dispatch({ type: "workspace/duplicate", id: active.id }) });
    for (const w of state.workspaces) {
      if (w.id !== active.id)
        items.push({ id: `ws:${w.id}`, title: `Switch to workspace: ${w.name}`, run: () => dispatch({ type: "workspace/switch", id: w.id }) });
    }
    for (const t of active.tabs) {
      if (t.id !== active.activeTabId)
        items.push({ id: `tab:${t.id}`, title: `Go to tab: ${t.title}`, hint: t.cwd, run: () => dispatch({ type: "tab/select", id: t.id }) });
    }
    for (const t of themes) {
      items.push({ id: `theme:${t.id}`, title: `Theme: ${t.name}`, run: () => dispatch({ type: "settings/update", patch: { themeId: t.id } }) });
    }
    return items;
  }, [settings, state.workspaces, active, runAction]);

  const historyItems = useMemo<PaletteItem[]>(
    () =>
      history.map((cmd, i) => ({
        id: `h${i}`,
        title: cmd.split("\n")[0],
        hint: cmd.includes("\n") ? "multi-line" : undefined,
        // Enter pastes the command at the prompt for editing; Ctrl/Cmd+Enter runs it.
        run: (runNow) => getTerminal(activeTabId)?.write(runNow ? `${cmd}\r` : cmd),
      })),
    [history, activeTabId],
  );

  return (
    <div className="app">
      {settings.sidebarVisible && <Sidebar workspaces={state.workspaces} activeId={active.id} dispatch={dispatch} />}
      <main className="main">
        <TabBar tabs={active.tabs} activeId={activeTabId} dispatch={dispatch} />
        <div className="terminals">
          {findOpen && (
            <FindBar
              tabId={activeTabId}
              onClose={() => {
                setFindOpen(false);
                focusTerminal();
              }}
            />
          )}
          {state.workspaces
            .filter((w) => launched.has(w.id))
            .map((w) => (
              <div key={w.id} className="workspace-pane" hidden={w.id !== active.id}>
                {w.tabs.map((t) => (
                  <div key={t.id} className="tab-pane" hidden={t.id !== w.activeTabId}>
                    <TerminalView
                      tabId={t.id}
                      themeId={settings.themeId}
                      fontSize={settings.fontSize}
                      isAppShortcut={isAppShortcut}
                      cwd={t.cwd}
                      active={w.id === active.id && t.id === w.activeTabId && overlay === null}
                      onCwd={(cwd) => dispatch({ type: "tab/cwd", id: t.id, cwd })}
                    />
                  </div>
                ))}
              </div>
            ))}
        </div>
      </main>
      {overlay === "palette" && <CommandPalette items={paletteItems} placeholder="Type a command…" onClose={closeOverlay} />}
      {overlay === "history" && (
        <CommandPalette
          items={historyItems}
          placeholder="Search command history (Enter inserts, Ctrl/Cmd+Enter runs)"
          onClose={closeOverlay}
        />
      )}
      {overlay === "settings" && (
        <SettingsModal
          settings={settings}
          onChange={(patch) => dispatch({ type: "settings/update", patch })}
          onClose={closeOverlay}
        />
      )}
    </div>
  );
}

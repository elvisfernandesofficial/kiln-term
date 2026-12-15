import { useEffect, useReducer, useRef, useState } from "react";
import { TerminalView } from "./TerminalView";
import { Sidebar } from "./Sidebar";
import { TabBar } from "./TabBar";
import { reducer, type AppState } from "./state";
import { loadState, saveState } from "./storage";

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
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    setLaunched((s) => (s.has(state.activeWorkspaceId) ? s : new Set(s).add(state.activeWorkspaceId)));
  }, [state.activeWorkspaceId]);

  useEffect(() => {
    const t = setTimeout(() => void saveState(state).catch((e) => console.error("save failed", e)), 300);
    return () => clearTimeout(t);
  }, [state]);

  useEffect(() => {
    const flush = () => void saveState(latest.current).catch(() => {});
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey) return;
      const s = latest.current;
      const ws = s.workspaces.find((w) => w.id === s.activeWorkspaceId)!;
      switch (e.key.toLowerCase()) {
        case "t": dispatch({ type: "tab/add" }); break;
        case "w": dispatch({ type: "tab/close", id: ws.activeTabId }); break;
        case "n": dispatch({ type: "workspace/create" }); break;
        default: return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const active = state.workspaces.find((w) => w.id === state.activeWorkspaceId)!;

  return (
    <div className="app">
      <Sidebar workspaces={state.workspaces} activeId={active.id} dispatch={dispatch} />
      <main className="main">
        <TabBar tabs={active.tabs} activeId={active.activeTabId} dispatch={dispatch} />
        <div className="terminals">
          {state.workspaces
            .filter((w) => launched.has(w.id))
            .map((w) => (
              <div key={w.id} className="workspace-pane" hidden={w.id !== active.id}>
                {w.tabs.map((t) => (
                  <div key={t.id} className="tab-pane" hidden={t.id !== w.activeTabId}>
                    <TerminalView
                      cwd={t.cwd}
                      active={w.id === active.id && t.id === w.activeTabId}
                      onCwd={(cwd) => dispatch({ type: "tab/cwd", id: t.id, cwd })}
                    />
                  </div>
                ))}
              </div>
            ))}
        </div>
      </main>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PaneArea } from "./PaneArea";
import { Sidebar } from "./Sidebar";
import { TabBar } from "./TabBar";
import { CommandPalette, type PaletteItem } from "./CommandPalette";
import { FindBar } from "./FindBar";
import { ContextMenu, type MenuItem, type MenuState } from "./ContextMenu";
import { SshModal } from "./SshModal";
import { HelpPanel } from "./HelpPanel";
import { EXTRA_COMMANDS, isExtraCommand, type ExtraCommandId } from "./help";
import { targetOf, type SshProfile } from "./ssh";
import { SettingsModal } from "./SettingsModal";
import { IconPicker } from "./IconPicker";
import { ArtPicker } from "./ArtPicker";
import { reducer, uid, type AppState, type Workspace } from "./state";
import { loadState, saveState } from "./storage";
import { SettingsMenu } from "./SettingsMenu";
import { ProcessesPanel } from "./ProcessesPanel";
import { ACTIONS, actionForEvent, bindingFor, displayCombo } from "./settings";
import { applyUiTheme, getTheme, themes } from "./themes";
import { getTerminal } from "./registry";
import { COLORS } from "./colors";
import { loadShells, type ShellInfo } from "./shells";
import { debugLog, debugLogPath } from "./log";
import { findLeaf, leaves } from "./panes";
import { startupInput } from "./startup";
import { findBusy, type BusyPane } from "./running";
import { buildWorkspaces, exportFileName, exportWorkspaces, parsePortable, stringifyPortable, type PortableFile } from "./portable";
import { openTextFile, saveTextFile } from "./portableIO";
import { CloseWorkspaceDialog, ImportDialog, ReleaseNotesDialog, RestartDialog, StartupEditor, StartupReview, type ImportChoice } from "./dialogs";
import { SnippetsDialog } from "./SnippetsDialog";
import { exportSnippets, mergeSnippets, parseSnippets, snippetRunInput, stringifySnippets } from "./snippets";
import { UpdateBanner } from "./UpdateBanner";
import { useUpdates } from "./useUpdates";

type CloseMode = "close" | "delete" | "deleteSaved";
type Overlay = "palette" | "history" | "settings" | "shortcuts" | "menu" | "icon" | "art" | "startup" | "import" | "review" | "restart" | "notes" | "snippets" | "snippetpick" | "ssh" | "help" | "closews" | "processes" | "saved" | null;
type IconTarget = { kind: "tab" | "workspace"; id: string };
type ArtTarget = { kind: "workspace" | "pane"; id: string };

/** Any folder a terminal in this workspace is working in (local terminals only). */
function workspaceFolder(w: Workspace): string | undefined {
  for (const t of w.tabs) for (const l of leaves(t.root)) if (l.cwd && !l.api && !l.ssh) return l.cwd;
  return undefined;
}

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
  const [renamingTab, setRenamingTab] = useState<string | null>(null);
  const [renamingWs, setRenamingWsRaw] = useState<string | null>(null);
  // Renaming needs room for a text box, so expand a collapsed sidebar first.
  const setRenamingWs = (id: string | null) => {
    setRenamingWsRaw(id);
    if (id && settings.sidebarCollapsed) dispatch({ type: "settings/update", patch: { sidebarCollapsed: false } });
  };
  const [iconTarget, setIconTarget] = useState<IconTarget | null>(null);
  const [artTarget, setArtTarget] = useState<ArtTarget | null>(null);
  const pickArt = useCallback((t: ArtTarget) => { setArtTarget(t); setOverlay("art"); }, []);
  const pickIcon = useCallback((t: IconTarget) => { setIconTarget(t); setOverlay("icon"); }, []);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const openMenu = useCallback((e: React.MouseEvent, items: MenuItem[]) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, items });
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const [history, setHistory] = useState<string[]>([]);
  const [shells, setShells] = useState<ShellInfo[]>([]);
  useEffect(() => {
    void loadShells().then((l) => setShells(l.shells));
  }, []);
  useEffect(() => {
    const panes = initial.workspaces.flatMap((w) =>
      w.tabs.flatMap((t) => leaves(t.root).map((l) => `${w.name}/${t.title}:${l.shell ?? "default"}@${l.cwd ?? "none"}`)),
    );
    debugLog(`restore workspaces=${initial.workspaces.length} panes=${panes.length} [${panes.join(" | ")}]`);
  }, [initial]);
  const latest = useRef(state);
  latest.current = state;
  // Panes that came from the saved state at launch; their startup commands only run if the user opted in.
  const restored = useMemo(
    () => new Set(initial.workspaces.flatMap((w) => w.tabs.flatMap((t) => leaves(t.root).map((l) => l.id)))),
    [initial],
  );
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(t);
  }, [notice]);
  const updates = useUpdates(state.settings.autoUpdate, setNotice);
  const [startupPane, setStartupPane] = useState<string | null>(null);
  const [reviewWs, setReviewWs] = useState<string | null>(null);
  const [closing, setClosing] = useState<{ id: string; mode: CloseMode; busy: BusyPane[] } | null>(null);
  const [pendingImport, setPendingImport] = useState<{ file: PortableFile; name: string } | null>(null);

  const { settings } = state;
  const active = state.workspaces.find((w) => w.id === state.activeWorkspaceId)!;
  const activeTabId = active.activeTabId;
  const activeTab = active.tabs.find((t) => t.id === activeTabId)!;
  const activePane = activeTab.focusedPane;

  useEffect(() => {
    setLaunched((s) => (s.has(state.activeWorkspaceId) ? s : new Set(s).add(state.activeWorkspaceId)));
  }, [state.activeWorkspaceId]);

  // Release builds get no browser menu (Reload, Inspect...). Dev builds keep it
  // on non-interactive areas so devtools stay reachable while developing.
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const block = (e: MouseEvent) => e.preventDefault();
    window.addEventListener("contextmenu", block);
    return () => window.removeEventListener("contextmenu", block);
  }, []);

  useEffect(() => applyUiTheme(getTheme(settings.themeId)), [settings.themeId]);

  useEffect(() => {
    const t = setTimeout(() => void saveState(state).catch((e) => console.error("save failed", e)), 300);
    return () => clearTimeout(t);
  }, [state]);

  useEffect(() => {
    const flush = () => void saveState(latest.current).catch(() => {});
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  const focusTerminal = useCallback(() => {
    requestAnimationFrame(() => {
      if (document.querySelector(".rename-input")) return; // don't steal focus from an inline rename
      const w = latest.current.workspaces.find((w) => w.id === latest.current.activeWorkspaceId)!;
      const t = w.tabs.find((t) => t.id === w.activeTabId);
      if (t) getTerminal(t.focusedPane)?.term.focus();
    });
  }, []);

  const editStartup = useCallback((paneId: string) => {
    setStartupPane(paneId);
    setOverlay("startup");
  }, []);

  const runStartupNow = useCallback((paneId: string) => {
    const s = latest.current;
    for (const w of s.workspaces) {
      for (const t of w.tabs) {
        const leaf = findLeaf(t.root, paneId);
        if (!leaf?.startup) continue;
        if (w.startupUntrusted) return setNotice("This workspace's startup commands are blocked. Review and allow them first.");
        getTerminal(paneId)?.write(startupInput(leaf.startup));
        return;
      }
    }
  }, []);

  const applyClose = useCallback((id: string, mode: CloseMode) => {
    const name = latest.current.workspaces.find((w) => w.id === id)?.name;
    dispatch({ type: mode === "close" ? "workspace/close" : mode === "delete" ? "workspace/delete" : "workspace/deleteSaved", id });
    if (mode === "close" && name) setNotice(`Closed "${name}". It is saved: reopen it from Saved workspaces.`);
  }, []);

  // Closing stops the terminals, so list anything still running first. Deleting always asks.
  const requestClose = useCallback(
    async (id: string, mode: CloseMode) => {
      if (mode === "deleteSaved") {
        if (!latest.current.closed?.some((w) => w.id === id)) return;
        setClosing({ id, mode, busy: [] });
        setOverlay("closews");
        return;
      }
      const ws = latest.current.workspaces.find((w) => w.id === id);
      if (!ws) return;
      const busy = await findBusy(ws, (paneId) => getTerminal(paneId)?.ptyId() ?? null);
      debugLog(`${mode} workspace "${ws.name}" running=${busy.length}`);
      if (busy.length === 0 && mode === "close") return applyClose(id, mode);
      setClosing({ id, mode, busy });
      setOverlay("closews");
    },
    [applyClose],
  );

  const openSaved = useCallback(
    (id: string) => {
      const ws = latest.current.closed?.find((w) => w.id === id);
      if (!ws) return;
      // Reopened terminals are new shells: startup commands run again (if the workspace is trusted).
      for (const t of ws.tabs) for (const l of leaves(t.root)) restored.delete(l.id);
      dispatch({ type: "workspace/open", id });
      focusTerminal();
    },
    [restored, focusTerminal],
  );

  const exportWs = useCallback(async (ids: string[] | "all") => {
    const s = latest.current;
    const every = [...s.workspaces, ...(s.closed ?? [])];
    const list = ids === "all" ? every : every.filter((w) => ids.includes(w.id));
    if (list.length === 0) return;
    try {
      const text = stringifyPortable(exportWorkspaces(list));
      const path = await saveTextFile(exportFileName(list, ids === "all"), text);
      if (path) setNotice(`Exported ${list.length === 1 ? `"${list[0].name}"` : `${list.length} workspaces`} to ${path}. The file includes folder paths and startup commands.`);
    } catch (e) {
      setNotice(`Export failed: ${String(e)}`);
    }
  }, []);

  const importWs = useCallback(async () => {
    try {
      const picked = await openTextFile();
      if (!picked) return;
      const parsed = parsePortable(picked.contents);
      if (!parsed.ok) return setNotice(`Could not import ${picked.name}: ${parsed.error}`);
      setPendingImport({ file: parsed.file, name: picked.name });
      setOverlay("import");
    } catch (e) {
      setNotice(`Import failed: ${String(e)}`);
    }
  }, []);

  const confirmImport = useCallback(
    (c: ImportChoice) => {
      if (!pendingImport) return;
      const workspaces = buildWorkspaces(pendingImport.file, { shells: shells.map((x) => x.id), allowStartup: c.allowStartup });
      dispatch({ type: "workspace/add", workspaces, onClash: c.onClash });
      debugLog(`imported ${workspaces.length} workspace(s) from ${pendingImport.name} allowStartup=${c.allowStartup}`);
      const blocked = workspaces.some((w) => w.startupUntrusted);
      setNotice(`Imported ${workspaces.length === 1 ? "1 workspace" : `${workspaces.length} workspaces`}.${blocked ? " Its startup commands are blocked until you allow them." : ""}`);
      setPendingImport(null);
      setOverlay(null);
      focusTerminal();
    },
    [pendingImport, shells, focusTerminal],
  );

  const exportSnips = useCallback(async () => {
    const list = latest.current.snippets ?? [];
    if (list.length === 0) return;
    try {
      const path = await saveTextFile("kiln-snippets.json", stringifySnippets(exportSnippets(list)), "Export snippets");
      if (path) setNotice(`Exported ${list.length === 1 ? "1 snippet" : `${list.length} snippets`} to ${path}.`);
    } catch (e) {
      setNotice(`Export failed: ${String(e)}`);
    }
  }, []);

  const importSnips = useCallback(async () => {
    try {
      const picked = await openTextFile("Import snippets");
      if (!picked) return;
      const parsed = parseSnippets(picked.contents);
      if (!parsed.ok) return setNotice(`Could not import ${picked.name}: ${parsed.error}`);
      const { snippets, added } = mergeSnippets(latest.current.snippets ?? [], parsed.snippets, uid);
      dispatch({ type: "snippets/set", snippets });
      setNotice(`Imported ${added} ${added === 1 ? "snippet" : "snippets"}${added < parsed.snippets.length ? ` (${parsed.snippets.length - added} already existed)` : ""}. Nothing was run.`);
    } catch (e) {
      setNotice(`Import failed: ${String(e)}`);
    }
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
        case "tab.newApi": dispatch({ type: "tab/addApi" }); break;
        case "tab.rename": setRenamingTab(ws.activeTabId); break;
        case "tab.close": dispatch({ type: "tab/close", id: ws.activeTabId }); break;
        case "tab.next": dispatch({ type: "tab/select", id: cycle(ws.tabs, ws.activeTabId, 1).id }); break;
        case "tab.moveLeft": dispatch({ type: "tab/move", id: ws.activeTabId, delta: -1 }); break;
        case "tab.moveRight": dispatch({ type: "tab/move", id: ws.activeTabId, delta: 1 }); break;
        case "tab.prev": dispatch({ type: "tab/select", id: cycle(ws.tabs, ws.activeTabId, -1).id }); break;
        case "pane.splitRight": dispatch({ type: "pane/split", dir: "row" }); break;
        case "pane.splitDown": dispatch({ type: "pane/split", dir: "column" }); break;
        case "pane.close": dispatch({ type: "pane/close" }); break;
        case "pane.focusLeft": dispatch({ type: "pane/focusDir", dir: "left" }); break;
        case "pane.focusRight": dispatch({ type: "pane/focusDir", dir: "right" }); break;
        case "pane.focusUp": dispatch({ type: "pane/focusDir", dir: "up" }); break;
        case "pane.focusDown": dispatch({ type: "pane/focusDir", dir: "down" }); break;
        case "workspace.new": dispatch({ type: "workspace/create" }); break;
        case "workspace.close": void requestClose(ws.id, "close"); break;
        case "workspace.saved":
          if ((s.closed ?? []).length) setOverlay("saved");
          else setNotice("No saved workspaces yet. Close a workspace to keep it here.");
          break;
        case "workspace.next": dispatch({ type: "workspace/switch", id: cycle(s.workspaces, ws.id, 1).id }); break;
        case "workspace.prev": dispatch({ type: "workspace/switch", id: cycle(s.workspaces, ws.id, -1).id }); break;
        case "find.open": setFindOpen(true); break;
        case "snippets.open": setOverlay((s.snippets ?? []).length ? "snippetpick" : "snippets"); break;
        case "history.open":
          void invoke<string[]>("history_load", { limit: 5000 }).then(setHistory).catch(() => setHistory([]));
          setOverlay("history");
          break;
        case "font.increase": dispatch({ type: "settings/update", patch: { fontSize: s.settings.fontSize + 1 } }); break;
        case "font.decrease": dispatch({ type: "settings/update", patch: { fontSize: s.settings.fontSize - 1 } }); break;
        case "settings.open": setOverlay("settings"); break;
        case "shortcuts.open": setOverlay("shortcuts"); break;
        case "help.open": setOverlay("help"); break;
        case "processes.open": setOverlay("processes"); break;
        case "sidebar.collapse": dispatch({ type: "settings/update", patch: { sidebarCollapsed: !s.settings.sidebarCollapsed, sidebarVisible: true } }); break;
        case "sidebar.toggle": dispatch({ type: "settings/update", patch: { sidebarVisible: !s.settings.sidebarVisible } }); break;
      }
    },
    [requestClose],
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

  const connectSsh = useCallback((p: SshProfile) => dispatch({ type: "tab/add", ssh: targetOf(p), title: p.name }), []);
  // Every command a help button may run besides keyboard actions. Typed on EXTRA_COMMANDS, so adding one there without handling it here fails the build.
  const extra: Record<ExtraCommandId, () => void> = {
    "snippets.manage": () => setOverlay("snippets"),
    "ssh.manage": () => setOverlay("ssh"),
    "ws.export": () => void exportWs([active.id]),
    "ws.exportAll": () => void exportWs("all"),
    "ws.import": () => void importWs(),
    "ws.rename": () => setRenamingWs(active.id),
    "ws.icon": () => pickIcon({ kind: "workspace", id: active.id }),
    "tab.icon": () => pickIcon({ kind: "tab", id: active.activeTabId }),
    "ws.art": () => pickArt({ kind: "workspace", id: active.id }),
    "pane.art": () => pickArt({ kind: "pane", id: activePane }),
    "startup.set": () => editStartup(activePane),
    "tab.duplicate": () => dispatch({ type: "tab/duplicate", id: active.activeTabId }),
    "update.check": () => void updates.check(),
    "debug.log": () =>
      void debugLogPath().then((p) => {
        getTerminal(activePane)?.term.write(`\r\n\x1b[36m[Kiln] Debug log: ${p ?? "unavailable"}\x1b[0m\r\n`);
      }),
  };
  const extraRef = useRef(extra);
  extraRef.current = extra;
  const runHelpCommand = useCallback(
    (id: string) => {
      if (isExtraCommand(id)) extraRef.current[id]();
      else runAction(id);
      // Dialogs and the palette take focus themselves; plain actions hand it back to the terminal.
      focusTerminal();
    },
    [runAction, focusTerminal],
  );

  const paletteItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = ACTIONS.filter((a) => a.id !== "palette.open").map((a) => ({
      id: a.id,
      title: a.title,
      hint: displayCombo(bindingFor(settings, a.id)),
      run: () => runAction(a.id),
    }));
    items.push({ id: "snippets.manage", title: EXTRA_COMMANDS["snippets.manage"], run: () => extraRef.current["snippets.manage"]() });
    items.push({ id: "update.check", title: EXTRA_COMMANDS["update.check"], run: () => extraRef.current["update.check"]() });
    items.push({ id: "debug.log", title: EXTRA_COMMANDS["debug.log"], run: () => extraRef.current["debug.log"]() });
    items.push({ id: "ws.export", title: EXTRA_COMMANDS["ws.export"], run: () => extraRef.current["ws.export"]() });
    items.push({ id: "ws.exportAll", title: EXTRA_COMMANDS["ws.exportAll"], run: () => extraRef.current["ws.exportAll"]() });
    items.push({ id: "ws.import", title: EXTRA_COMMANDS["ws.import"], run: () => extraRef.current["ws.import"]() });
    items.push({ id: "startup.set", title: EXTRA_COMMANDS["startup.set"], run: () => extraRef.current["startup.set"]() });
    items.push({ id: "startup.run", title: "Run startup command now (current pane)", run: () => runStartupNow(activePane) });
    if (active.tabs.some((t) => leaves(t.root).some((l) => l.startup)))
      items.push({ id: "startup.review", title: active.startupUntrusted ? "Review blocked startup commands…" : "Review startup commands…", run: () => { setReviewWs(active.id); setOverlay("review"); } });
    items.push({ id: "ws.rename", title: EXTRA_COMMANDS["ws.rename"], run: () => extraRef.current["ws.rename"]() });
    for (const sh of shells) {
      items.push({ id: `newshell:${sh.id}`, title: `New terminal with: ${sh.name}`, run: () => dispatch({ type: "tab/add", shell: sh.id }) });
      items.push({ id: `splitshell:${sh.id}`, title: `Split pane right with: ${sh.name}`, run: () => dispatch({ type: "pane/split", dir: "row", shell: sh.id }) });
    }
    items.push({ id: "ssh.manage", title: EXTRA_COMMANDS["ssh.manage"], run: () => extraRef.current["ssh.manage"]() });
    for (const p of settings.sshProfiles) {
      items.push({ id: `ssh:${p.id}`, title: `SSH: ${p.name}`, run: () => connectSsh(p) });
      items.push({ id: `sshsplit:${p.id}`, title: `Split pane right with SSH: ${p.name}`, run: () => dispatch({ type: "pane/split", dir: "row", ssh: targetOf(p) }) });
    }
    items.push({ id: "tab.duplicate", title: EXTRA_COMMANDS["tab.duplicate"], run: () => extraRef.current["tab.duplicate"]() });
    items.push({ id: "tab.closeOthers", title: "Close other tabs", run: () => dispatch({ type: "tab/closeOthers", id: active.activeTabId }) });
    for (const c of COLORS) {
      items.push({ id: `tabcolor:${c.id}`, title: `Color current tab: ${c.name}`, run: () => dispatch({ type: "tab/color", id: active.activeTabId, color: c.id }) });
      items.push({ id: `wscolor:${c.id}`, title: `Color current workspace: ${c.name}`, run: () => dispatch({ type: "workspace/color", id: active.id, color: c.id }) });
    }
    items.push({ id: "tab.icon", title: EXTRA_COMMANDS["tab.icon"], run: () => extraRef.current["tab.icon"]() });
    items.push({ id: "ws.icon", title: EXTRA_COMMANDS["ws.icon"], run: () => extraRef.current["ws.icon"]() });
    items.push({ id: "ws.art", title: EXTRA_COMMANDS["ws.art"], run: () => extraRef.current["ws.art"]() });
    items.push({ id: "pane.art", title: EXTRA_COMMANDS["pane.art"], run: () => extraRef.current["pane.art"]() });
    items.push({ id: "icon.clear", title: "Clear icons of current tab and workspace", run: () => { dispatch({ type: "tab/icon", id: active.activeTabId }); dispatch({ type: "workspace/icon", id: active.id }); } });
    items.push({ id: "color.clear", title: "Clear colors of current tab and workspace", run: () => { dispatch({ type: "tab/color", id: active.activeTabId }); dispatch({ type: "workspace/color", id: active.id }); } });
    items.push({ id: "ws.duplicate", title: "Duplicate current workspace", run: () => dispatch({ type: "workspace/duplicate", id: active.id }) });
    for (const w of state.closed ?? []) {
      items.push({ id: `savedws:${w.id}`, title: `Open saved workspace: ${w.name}`, hint: `${w.tabs.length} ${w.tabs.length === 1 ? "tab" : "tabs"}`, run: () => openSaved(w.id) });
    }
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
  }, [settings, state.workspaces, state.closed, openSaved, active, runAction, shells, pickIcon, pickArt, connectSsh, exportWs, importWs, editStartup, runStartupNow, activePane, updates.check]);

  const savedItems = useMemo<PaletteItem[]>(
    () =>
      (state.closed ?? []).map((w) => ({
        id: w.id,
        title: w.name,
        hint: `${w.tabs.length} ${w.tabs.length === 1 ? "tab" : "tabs"}`,
        run: () => openSaved(w.id),
      })),
    [state.closed, openSaved],
  );

  const snippetItems = useMemo<PaletteItem[]>(
    () =>
      (state.snippets ?? []).map((s) => ({
        id: s.id,
        title: s.name,
        hint: s.command.includes("\n") ? "multi-line" : s.command,
        // Enter types it at the prompt for editing (pasted, so a multi-line snippet does not run); Ctrl/Cmd+Enter runs it.
        run: (runNow) => {
          const h = getTerminal(activePane);
          if (!h) return;
          if (runNow) h.write(snippetRunInput(s));
          else h.term.paste(s.command);
        },
      })),
    [state.snippets, activePane],
  );

  const historyItems = useMemo<PaletteItem[]>(
    () =>
      history.map((cmd, i) => ({
        id: `h${i}`,
        title: cmd.split("\n")[0],
        hint: cmd.includes("\n") ? "multi-line" : undefined,
        // Enter pastes the command at the prompt for editing; Ctrl/Cmd+Enter runs it.
        run: (runNow) => getTerminal(activePane)?.write(runNow ? `${cmd}\r` : cmd),
      })),
    [history, activePane],
  );

  return (
    <div className="app">
      {settings.sidebarVisible && <Sidebar collapsed={settings.sidebarCollapsed} onToggleCollapse={() => dispatch({ type: "settings/update", patch: { sidebarCollapsed: !settings.sidebarCollapsed } })} workspaces={state.workspaces} saved={state.closed ?? []} onCloseWorkspace={(id) => void requestClose(id, "close")} onDeleteWorkspace={(id) => void requestClose(id, "delete")} onOpenSaved={openSaved} onDeleteSaved={(id) => void requestClose(id, "deleteSaved")} onShowSaved={() => setOverlay("saved")} activeId={active.id} dispatch={dispatch} renaming={renamingWs} setRenaming={setRenamingWs} openMenu={openMenu} onExport={(id) => void exportWs([id])} onImport={() => void importWs()} onReviewStartup={(id) => { setReviewWs(id); setOverlay("review"); }} pickIcon={pickIcon} pickArt={pickArt} themeId={settings.themeId} />}
      <main className="main">
        <TabBar tabs={active.tabs} activeId={activeTabId} dispatch={dispatch} renaming={renamingTab} setRenaming={setRenamingTab} openMenu={openMenu} shells={shells} sshProfiles={settings.sshProfiles} onConnectSsh={connectSsh} onNewApi={() => dispatch({ type: "tab/addApi" })} onManageSsh={() => setOverlay("ssh")} startupBlocked={!!active.startupUntrusted} onEditStartup={editStartup} pickIcon={pickIcon} onHelp={() => setOverlay("help")} onSettingsMenu={() => setOverlay("menu")} />
        {active.startupUntrusted && active.tabs.some((t) => leaves(t.root).some((l) => l.startup)) && (
          <div className="startup-banner" role="alert">
            <span>⚠ This workspace has startup commands that are blocked. They will not run until you allow them.</span>
            <button className="btn" onClick={() => { setReviewWs(active.id); setOverlay("review"); }}>Review…</button>
          </div>
        )}
        {updates.status && (
          <UpdateBanner
            status={updates.status}
            onUpdate={() => void updates.download()}
            onRestart={() => setOverlay("restart")}
            onLater={updates.later}
            onNotes={() => setOverlay("notes")}
          />
        )}
        <div className="terminals">
          {findOpen && (
            <FindBar
              paneId={activePane}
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
                    <PaneArea
                      root={t.root}
                      focusedPane={t.focusedPane}
                      themeId={settings.themeId}
                      fontSize={settings.fontSize}
                      defaultShell={settings.defaultShell}
                      isAppShortcut={isAppShortcut}
                      active={w.id === active.id && t.id === w.activeTabId && overlay === null && renamingTab === null && renamingWs === null}
                      onFocusPane={(id) => dispatch({ type: "pane/focus", id })}
                      onCwd={(id, cwd) => dispatch({ type: "pane/cwd", id, cwd })}
                      onResize={(splitId, ratio) => dispatch({ type: "pane/resize", splitId, ratio })}
                      onSplit={(id, dir) => dispatch({ type: "pane/split", dir, id })}
                      onClosePane={(id) => {
                        dispatch({ type: "pane/close", id });
                        focusTerminal();
                      }}
                      openMenu={openMenu}
                      startupTrusted={!w.startupUntrusted}
                      restored={restored}
                      startupOnRestore={settings.startupOnRestore}
                      onEditStartup={editStartup}
                      onRunStartup={runStartupNow}
                      workspaceArt={w.art}
                      folder={workspaceFolder(w)}
                      artOpacity={settings.artOpacity}
                      onPickArt={(id) => pickArt({ kind: "pane", id })}
                      onApiChange={(id, api) => dispatch({ type: "pane/api", id, api })}
                    />
                  </div>
                ))}
              </div>
            ))}
        </div>
      </main>
      {menu && <ContextMenu {...menu} onClose={closeMenu} />}
      {overlay === "processes" && <ProcessesPanel workspaces={state.workspaces} onClose={closeOverlay} />}
      {overlay === "help" && <HelpPanel settings={settings} onRun={runHelpCommand} onClose={closeOverlay} />}
      {overlay === "palette" && <CommandPalette items={paletteItems} placeholder="Type a command…" onClose={closeOverlay} />}
      {overlay === "saved" && (
        <CommandPalette items={savedItems} placeholder="Search saved workspaces (Enter opens)" onClose={closeOverlay} />
      )}
      {overlay === "closews" && closing && (
        <CloseWorkspaceDialog
          name={[...state.workspaces, ...(state.closed ?? [])].find((w) => w.id === closing.id)?.name ?? ""}
          mode={closing.mode}
          busy={closing.busy}
          onClose={() => { setClosing(null); closeOverlay(); }}
          onConfirm={() => {
            applyClose(closing.id, closing.mode);
            setClosing(null);
            closeOverlay();
          }}
        />
      )}
      {overlay === "snippetpick" && (
        <CommandPalette
          items={snippetItems}
          placeholder="Search snippets (Enter inserts, Ctrl/Cmd+Enter runs)"
          onClose={closeOverlay}
        />
      )}
      {overlay === "snippets" && (
        <SnippetsDialog
          snippets={state.snippets ?? []}
          onChange={(snippets) => dispatch({ type: "snippets/set", snippets })}
          onImport={() => void importSnips()}
          onExport={() => void exportSnips()}
          onClose={closeOverlay}
        />
      )}
      {overlay === "history" && (
        <CommandPalette
          items={historyItems}
          placeholder="Search command history (Enter inserts, Ctrl/Cmd+Enter runs)"
          onClose={closeOverlay}
        />
      )}
      {overlay === "startup" && startupPane && (() => {
        const owner = state.workspaces.find((w) => w.tabs.some((t) => findLeaf(t.root, startupPane)));
        const leaf = owner?.tabs.map((t) => findLeaf(t.root, startupPane)).find(Boolean);
        if (!owner || !leaf) return null;
        return (
          <StartupEditor
            value={leaf.startup}
            blocked={!!owner.startupUntrusted}
            onClose={closeOverlay}
            onSave={(v) => {
              dispatch({ type: "pane/startup", id: startupPane, startup: v });
              closeOverlay();
            }}
          />
        );
      })()}
      {overlay === "import" && pendingImport && (
        <ImportDialog
          file={pendingImport.file}
          fileName={pendingImport.name}
          existingNames={state.workspaces.map((w) => w.name)}
          shells={shells}
          onConfirm={confirmImport}
          onClose={() => {
            setPendingImport(null);
            closeOverlay();
          }}
        />
      )}
      {overlay === "review" && reviewWs && state.workspaces.find((w) => w.id === reviewWs) && (
        <StartupReview
          workspace={state.workspaces.find((w) => w.id === reviewWs)!}
          onClose={closeOverlay}
          onAllow={() => {
            dispatch({ type: "workspace/trust", id: reviewWs, trusted: true });
            closeOverlay();
          }}
          onRemove={() => {
            dispatch({ type: "workspace/clearStartup", id: reviewWs });
            closeOverlay();
          }}
        />
      )}
      {notice && (
        <div className="toast" role="status" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}
      {overlay === "icon" && iconTarget && (() => {
        const ws = state.workspaces.find((w) => (iconTarget.kind === "workspace" ? w.id === iconTarget.id : w.tabs.some((t) => t.id === iconTarget.id)));
        const cur = iconTarget.kind === "workspace" ? ws?.icon : ws?.tabs.find((t) => t.id === iconTarget.id)?.icon;
        return (
          <IconPicker
            title={iconTarget.kind === "workspace" ? "Workspace icon" : "Tab icon"}
            current={cur}
            onPick={(icon) => dispatch({ type: iconTarget.kind === "workspace" ? "workspace/icon" : "tab/icon", id: iconTarget.id, icon })}
            onClose={closeOverlay}
          />
        );
      })()}
      {overlay === "art" && artTarget && (() => {
        const ws = state.workspaces.find((w) => (artTarget.kind === "workspace" ? w.id === artTarget.id : w.tabs.some((t) => findLeaf(t.root, artTarget.id))));
        const cur = artTarget.kind === "workspace" ? ws?.art : ws?.tabs.map((t) => findLeaf(t.root, artTarget.id)).find(Boolean)?.art;
        return (
          <ArtPicker
            title={artTarget.kind === "workspace" ? "Workspace background" : "Terminal background"}
            themeId={settings.themeId}
            forPane={artTarget.kind === "pane"}
            current={cur}
            onPick={(art) => dispatch({ type: artTarget.kind === "workspace" ? "workspace/art" : "pane/art", id: artTarget.id, art })}
            onClose={closeOverlay}
          />
        );
      })()}
      {overlay === "menu" && (
        <SettingsMenu
          items={paletteItems}
          onOpenSettings={() => setOverlay("settings")}
          onOpenShortcuts={() => setOverlay("shortcuts")}
          onClose={closeOverlay}
        />
      )}
      {(overlay === "settings" || overlay === "shortcuts") && (
        <SettingsModal
          initialTab={overlay === "shortcuts" ? "shortcuts" : "general"}
          settings={settings}
          shells={shells}
          onChange={(patch) => dispatch({ type: "settings/update", patch })}
          onCheckUpdates={() => void updates.check()}
          onManageSsh={() => setOverlay("ssh")}
          onClose={closeOverlay}
        />
      )}
      {overlay === "ssh" && (
        <SshModal
          profiles={settings.sshProfiles}
          onChange={(sshProfiles) => dispatch({ type: "settings/update", patch: { sshProfiles } })}
          onConnect={(p) => { connectSsh(p); setOverlay(null); }}
          onClose={closeOverlay}
        />
      )}
      {overlay === "restart" && updates.status && (
        <RestartDialog
          version={updates.status.version}
          terminals={state.workspaces.filter((w) => launched.has(w.id)).reduce((n, w) => n + w.tabs.reduce((m, t) => m + leaves(t.root).length, 0), 0)}
          onRestart={() => { setOverlay(null); void updates.restart(); }}
          onClose={closeOverlay}
        />
      )}
      {overlay === "notes" && updates.status?.kind === "available" && (
        <ReleaseNotesDialog version={updates.status.version} notes={updates.status.notes} onClose={closeOverlay} />
      )}
    </div>
  );
}

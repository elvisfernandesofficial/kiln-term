import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import { spawnPty, type PtyHandle } from "./pty";
import { SearchAddon } from "@xterm/addon-search";
import { getTheme } from "./themes";
import { registerTerminal, unregisterTerminal } from "./registry";
import { parseOsc7, parseOsc9 } from "./osc7";

interface Props {
  /** Id of the pane this terminal belongs to. */
  paneId: string;
  themeId: string;
  fontSize: number;
  /** Return true if the key event is an app shortcut that must not reach the shell. */
  isAppShortcut: (e: KeyboardEvent) => boolean;
  /** Shell id to start. Only read when the terminal first mounts. */
  shell?: string;
  /** Directory to start in. Only read when the terminal first mounts. */
  cwd?: string;
  /** True when the pane is on screen (its tab and workspace are selected, no overlay). */
  active: boolean;
  /** True for the pane that receives keyboard input. */
  focused: boolean;
  /** Called when the user clicks into or tabs into this terminal. */
  onFocusPane?: () => void;
  /** Called whenever the shell reports a new working directory. */
  onCwd?: (cwd: string) => void;
}

export function TerminalView({ paneId, themeId, fontSize, isAppShortcut, shell, cwd, active, focused, onFocusPane, onCwd }: Props) {
  const isShortcutRef = useRef(isAppShortcut);
  isShortcutRef.current = isAppShortcut;
  const onFocusRef = useRef(onFocusPane);
  onFocusRef.current = onFocusPane;
  const onCwdRef = useRef(onCwd);
  onCwdRef.current = onCwd;
  const host = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);

  useEffect(() => {
    const el = host.current!;
    const term = new Terminal({
      fontFamily: '"Cascadia Code", "JetBrains Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace',
      fontSize,
      cursorBlink: true,
      scrollback: 10000,
      allowProposedApi: true,
      theme: getTheme(themeId).terminal,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    const search = new SearchAddon();
    term.loadAddon(search);
    // App shortcuts bubble up to the window handler instead of going to the shell.
    term.attachCustomKeyEventHandler((e) => !isShortcutRef.current(e));
    term.parser.registerOscHandler(7, (data) => {
      const dir = parseOsc7(data);
      if (dir) onCwdRef.current?.(dir);
      return true;
    });
    // cmd.exe has no hooks, so its prompt reports the directory with OSC 9;9.
    term.parser.registerOscHandler(9, (data) => {
      const dir = parseOsc9(data);
      if (!dir) return false;
      onCwdRef.current?.(dir);
      return true;
    });
    term.open(el);
    if (el.offsetParent !== null) fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    let pty: PtyHandle | null = null;
    let disposed = false;

    spawnPty({
      cols: term.cols,
      rows: term.rows,
      cwd,
      shell,
      onData: (bytes) => term.write(bytes),
      onExit: (code) =>
        term.write(`\r\n\x1b[2m[process exited${code != null ? ` with code ${code}` : ""}]\x1b[0m\r\n`),
    })
      .then((h) => {
        if (disposed) {
          void h.kill();
          return;
        }
        pty = h;
        registerTerminal(paneId, { term, search, write: (d) => void h.write(d) });
        void h.resize(term.cols, term.rows);
      })
      .catch((e) => term.write(`\x1b[31mFailed to start shell: ${String(e)}\x1b[0m\r\n`));

    const input = term.onData((d) => void pty?.write(d));
    const resize = term.onResize(({ cols, rows }) => void pty?.resize(cols, rows));
    const onFocusIn = () => onFocusRef.current?.();
    el.addEventListener("focusin", onFocusIn);
    const observer = new ResizeObserver(() => {
      if (el.offsetParent !== null) fit.fit();
    });
    observer.observe(el);

    return () => {
      disposed = true;
      observer.disconnect();
      el.removeEventListener("focusin", onFocusIn);
      input.dispose();
      resize.dispose();
      unregisterTerminal(paneId);
      void pty?.kill();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.options.theme = getTheme(themeId).terminal;
  }, [themeId]);

  useEffect(() => {
    const term = termRef.current;
    if (!term || term.options.fontSize === fontSize) return;
    term.options.fontSize = fontSize;
    fitRef.current?.fit();
  }, [fontSize]);

  useEffect(() => {
    if (!active) return;
    const id = requestAnimationFrame(() => {
      fitRef.current?.fit();
      if (focused) termRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [active, focused]);

  return <div className="terminal-host" ref={host} data-pane-id={paneId} />;
}

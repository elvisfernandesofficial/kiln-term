import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import { spawnPty } from "./pty";
import { describe as describeTarget, type SshTarget } from "./ssh";
import { PtySession } from "./session";
import { SearchAddon } from "@xterm/addon-search";
import { getTheme } from "./themes";
import { registerPty, registerTerminal, unregisterPty, unregisterTerminal } from "./registry";
import { parseOsc7, parseOsc9 } from "./osc7";
import { CwdTracker } from "./cwd";
import { debugLog } from "./log";
import { shouldRunStartup, startupInput } from "./startup";

const SILENCE_MS = 5000;

interface Props {
  /** Id of the pane this terminal belongs to. */
  paneId: string;
  themeId: string;
  fontSize: number;
  /** Return true if the key event is an app shortcut that must not reach the shell. */
  isAppShortcut: (e: KeyboardEvent) => boolean;
  /** Shell id to start. Only read when the terminal first mounts. */
  shell?: string;
  /** Connect with ssh instead of starting a local shell. */
  ssh?: SshTarget;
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
  /** The last known good directory of this pane, used when the shell is restarted. */
  currentCwd?: string;
  /** Startup command for this pane, typed into the shell once it is ready. */
  startup?: string;
  /** False while the workspace's startup commands are blocked (imported, not allowed). */
  startupTrusted?: boolean;
  /** This pane was loaded from the saved state when Kiln launched. */
  restored?: boolean;
  /** The user wants startup commands to run on restore too. */
  startupOnRestore?: boolean;
}

const termTheme = (id: string) => ({ ...getTheme(id).terminal, background: "#00000000" });

export function TerminalView({ paneId, themeId, fontSize, isAppShortcut, shell, ssh, cwd, active, focused, onFocusPane, onCwd, currentCwd, startup, startupTrusted = true, restored = false, startupOnRestore = false }: Props) {
  const isShortcutRef = useRef(isAppShortcut);
  isShortcutRef.current = isAppShortcut;
  const onFocusRef = useRef(onFocusPane);
  onFocusRef.current = onFocusPane;
  const onCwdRef = useRef(onCwd);
  onCwdRef.current = onCwd;
  const startupRef = useRef({ startup, startupTrusted, restored, startupOnRestore });
  startupRef.current = { startup, startupTrusted, restored, startupOnRestore };
  const sshRef = useRef(ssh);
  sshRef.current = ssh;
  const host = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);

  // The terminal is created the first time its pane is shown, never while it is
  // hidden: xterm cannot measure itself in a display:none element, which left
  // panes blank, and the shell then starts with the right size.
  const [shown, setShown] = useState(active);
  useEffect(() => {
    if (active) setShown(true);
  }, [active]);
  // Bumped to start a fresh shell in the same terminal after the old one exited.
  const [session, setSession] = useState(0);
  const [exit, setExit] = useState<{ code: number | null; quick: boolean } | null>(null);
  const [silent, setSilent] = useState(false);
  const cwdRef = useRef(currentCwd ?? cwd);
  cwdRef.current = currentCwd ?? cwdRef.current;

  useEffect(() => {
    if (!shown) return;
    const el = host.current!;
    const tracker = new CwdTracker();
    const term = new Terminal({
      fontFamily: '"Cascadia Code", "JetBrains Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace',
      fontSize,
      cursorBlink: true,
      scrollback: 10000,
      allowProposedApi: true,
      // Transparent so the pane's line-art background (PaneArea) shows through.
      allowTransparency: true,
      theme: termTheme(themeId),
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    const search = new SearchAddon();
    term.loadAddon(search);
    // App shortcuts bubble up to the window handler instead of going to the shell.
    term.attachCustomKeyEventHandler((e) => !isShortcutRef.current(e));
    const report = (dir: string | null) => {
      if (!dir) return;
      if (tracker.isHolding) return;
      onCwdRef.current?.(dir);
    };
    term.parser.registerOscHandler(7, (data) => {
      report(parseOsc7(data));
      return true;
    });
    // cmd.exe has no hooks, so its prompt reports the directory with OSC 9;9.
    term.parser.registerOscHandler(9, (data) => {
      const dir = parseOsc9(data);
      if (!dir) return false;
      report(dir);
      return true;
    });
    term.open(el);
    if (el.offsetParent !== null) fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    const startedAt = Date.now();
    debugLog(`pane ${paneId} start shell=${shell ?? "default"} cwd=${cwdRef.current ?? "none"} size=${term.cols}x${term.rows} session=${session}`);
    setExit(null);
    setSilent(false);

    // Decided once per shell start: later edits never type into a running shell.
    if (sshRef.current) term.write(`\x1b[2m[Kiln] Connecting to ${describeTarget(sshRef.current)}…\x1b[0m\r\n`);
    const st = startupRef.current;
    const runStartup = shouldRunStartup({
      command: st.startup,
      trusted: st.startupTrusted,
      restored: st.restored,
      onRestore: st.startupOnRestore,
      restart: session > 0,
    });
    if (st.startup && !runStartup) debugLog(`pane ${paneId} startup command not run (trusted=${st.startupTrusted} restored=${st.restored})`);

    const pty = new PtySession(
      {
        cols: term.cols,
        rows: term.rows,
        cwd: cwdRef.current,
        shell,
        ssh: sshRef.current,
        startup: runStartup && st.startup ? startupInput(st.startup) : undefined,
        onStartupSent: () => debugLog(`pane ${paneId} startup command sent`),
        onData: (bytes) => term.write(bytes),
        onFirstOutput: () => {
          setSilent(false);
          debugLog(`pane ${paneId} first output after ${Date.now() - startedAt}ms`);
        },
        onCwdFallback: (requested, used) => {
          tracker.fellBack();
          debugLog(`pane ${paneId} cwd fallback requested=${requested} used=${used ?? "none"}`);
          term.write(
            `\x1b[33m[Kiln] ${requested} is no longer available. Started in ${used ?? "the default directory"} instead.\x1b[0m\r\n`,
          );
        },
        onExit: (code) => {
          const quick = Date.now() - startedAt < 3000;
          debugLog(`pane ${paneId} shell exited code=${code} after ${Date.now() - startedAt}ms`);
          setExit({ code, quick });
          term.write(`\r\n\x1b[2m[process exited${code != null ? ` with code ${code}` : ""}. Press Enter to restart]\x1b[0m\r\n`);
        },
        onReady: (h) => {
          debugLog(`pane ${paneId} spawned pty=${h.id}`);
          registerTerminal(paneId, { term, search, write: (d) => pty.write(d), ptyId: () => pty.id });
          registerPty(paneId, h.id);
        },
        onKill: (id, why) => debugLog(`pane ${paneId} kill pty=${id} (${why})`),
        onError: (e) => {
          debugLog(`pane ${paneId} spawn failed: ${String(e)}`);
          setExit({ code: null, quick: true });
          term.write(`\x1b[31mFailed to start shell: ${String(e)}\x1b[0m\r\n\x1b[2m[Press Enter to try again]\x1b[0m\r\n`);
        },
      },
      spawnPty,
    );
    // If nothing at all has been printed after a few seconds, say so.
    const watchdog = setTimeout(() => {
      if (!pty.hasOutput && !pty.isExited) {
        debugLog(`pane ${paneId} no output after ${SILENCE_MS}ms pty=${pty.id ?? "none"}`);
        setSilent(true);
      }
    }, SILENCE_MS);

    const input = term.onData((d) => {
      if (pty.isExited) {
        // The shell is gone: Enter starts a new one.
        if (d === "\r") restartRef.current();
        return;
      }
      tracker.input();
      pty.write(d);
    });
    const resize = term.onResize(({ cols, rows }) => pty.resize(cols, rows));
    const onFocusIn = () => onFocusRef.current?.();
    el.addEventListener("focusin", onFocusIn);
    const observer = new ResizeObserver(() => {
      if (el.offsetParent !== null) fit.fit();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      el.removeEventListener("focusin", onFocusIn);
      input.dispose();
      resize.dispose();
      clearTimeout(watchdog);
      unregisterTerminal(paneId);
      unregisterPty(paneId);
      pty.dispose();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, session]);

  const restartRef = useRef(() => {});
  restartRef.current = () => {
    debugLog(`pane ${paneId} restart requested`);
    setExit(null);
    setSession((n) => n + 1);
  };

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.options.theme = termTheme(themeId);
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
      // Repaint after being hidden so a pane never comes back blank.
      termRef.current?.refresh(0, Math.max(0, (termRef.current?.rows ?? 1) - 1));
      if (focused) termRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [active, focused, shown]);

  return (
    <div className="terminal-wrap">
      <div className="terminal-host" ref={host} data-pane-id={paneId} />
      {silent && !exit && (
        <div className="shell-exited">
          <span className="shell-exited-hint">{ssh ? "Still connecting. Slow networks can take a while." : "This shell has not printed anything yet."}</span>
          <button className="shell-exited-btn" onClick={() => restartRef.current()}>
            {ssh ? "Reconnect" : "Restart shell"}
          </button>
        </div>
      )}
      {exit && (
        <div className="shell-exited">
          <button className="shell-exited-btn" onClick={() => restartRef.current()}>
            {ssh ? "Reconnect" : "Restart shell"}
          </button>
          {exit.quick && <span className="shell-exited-hint">It stopped right away. Details are in the debug log.</span>}
        </div>
      )}
    </div>
  );
}

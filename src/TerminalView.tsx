import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import { spawnPty, type PtyHandle } from "./pty";
import { kilnDark } from "./themes";
import { parseOsc7 } from "./osc7";

interface Props {
  /** Directory to start in. Only read when the terminal first mounts. */
  cwd?: string;
  active: boolean;
  /** Called whenever the shell reports a new working directory. */
  onCwd?: (cwd: string) => void;
}

// App-level shortcuts must reach the window handler instead of the shell.
const APP_SHORTCUT = /^[twn]$/i;

export function TerminalView({ cwd, active, onCwd }: Props) {
  const onCwdRef = useRef(onCwd);
  onCwdRef.current = onCwd;
  const host = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);

  useEffect(() => {
    const el = host.current!;
    const term = new Terminal({
      fontFamily: '"Cascadia Code", "JetBrains Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace',
      fontSize: 14,
      cursorBlink: true,
      scrollback: 10000,
      allowProposedApi: true,
      theme: kilnDark,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.attachCustomKeyEventHandler((e) => {
      const mod = e.ctrlKey || e.metaKey;
      return !(mod && e.shiftKey && APP_SHORTCUT.test(e.key));
    });
    term.parser.registerOscHandler(7, (data) => {
      const dir = parseOsc7(data);
      if (dir) onCwdRef.current?.(dir);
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
        void h.resize(term.cols, term.rows);
      })
      .catch((e) => term.write(`\x1b[31mFailed to start shell: ${String(e)}\x1b[0m\r\n`));

    const input = term.onData((d) => void pty?.write(d));
    const resize = term.onResize(({ cols, rows }) => void pty?.resize(cols, rows));
    const observer = new ResizeObserver(() => {
      if (el.offsetParent !== null) fit.fit();
    });
    observer.observe(el);

    return () => {
      disposed = true;
      observer.disconnect();
      input.dispose();
      resize.dispose();
      void pty?.kill();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!active) return;
    const id = requestAnimationFrame(() => {
      fitRef.current?.fit();
      termRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [active]);

  return <div className="terminal-host" ref={host} />;
}

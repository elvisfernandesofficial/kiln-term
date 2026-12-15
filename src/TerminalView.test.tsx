// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const spawnedOpts: { onData: (b: Uint8Array) => void }[] = [];
const spawned: { onData: (b: Uint8Array) => void; kill: ReturnType<typeof vi.fn>; written: string[] }[] = [];

vi.mock("./pty", () => ({
  spawnPty: vi.fn(async (opts: { onData: (b: Uint8Array) => void }) => {
    spawnedOpts.push(opts);
    const rec = { onData: opts.onData, kill: vi.fn(async () => {}), written: [] as string[] };
    spawned.push(rec);
    return {
      id: `pty-${spawned.length}`,
      write: async (d: string) => void rec.written.push(d),
      resize: async () => {},
      kill: rec.kill,
    };
  }),
}));
vi.mock("./log", () => ({ debugLog: vi.fn() }));

let lastDataHandler: ((d: string) => void) | null = null;
vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    cols = 80;
    rows = 24;
    options = {};
    parser = { registerOscHandler: () => ({ dispose() {} }) };
    loadAddon() {}
    attachCustomKeyEventHandler() {}
    open() {}
    write() {}
    refresh() {}
    focus() {}
    dispose() {}
    onData(cb: (d: string) => void) {
      lastDataHandler = cb;
      return { dispose() {} };
    }
    onResize() {
      return { dispose() {} };
    }
  },
}));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { fit() {} } }));
vi.mock("@xterm/addon-web-links", () => ({ WebLinksAddon: class {} }));
vi.mock("@xterm/addon-search", () => ({ SearchAddon: class {} }));
vi.mock("@xterm/xterm/css/xterm.css", () => ({}));

import { TerminalView } from "./TerminalView";

class RO {
  observe() {}
  disconnect() {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = RO;

describe("TerminalView under React.StrictMode", () => {
  beforeEach(() => {
    spawned.length = 0;
    spawnedOpts.length = 0;
    lastDataHandler = null;
  });

  it("starts exactly one shell per pane and keeps it alive", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <React.StrictMode>
          <TerminalView paneId="p1" themeId="kiln" fontSize={14} isAppShortcut={() => false} active focused />
          <TerminalView paneId="p2" themeId="kiln" fontSize={14} isAppShortcut={() => false} active focused={false} />
        </React.StrictMode>,
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(spawned.length).toBe(2);
    expect(spawned.every((s) => s.kill.mock.calls.length === 0)).toBe(true);
    await act(async () => root.unmount());
    expect(spawned.every((s) => s.kill.mock.calls.length === 1)).toBe(true);
  });

  it("delivers terminal replies typed before the shell handle arrived", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <React.StrictMode>
          <TerminalView paneId="p1" themeId="kiln" fontSize={14} isAppShortcut={() => false} active focused />
        </React.StrictMode>,
      );
    });
    lastDataHandler?.("\x1b[1;1R");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(spawned.length).toBe(1);
    expect(spawned[0].written).toContain("\x1b[1;1R");
    await act(async () => root.unmount());
  });

  const mountWith = async (props: { startup?: string; startupTrusted?: boolean; restored?: boolean; startupOnRestore?: boolean }) => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(<TerminalView paneId="p1" themeId="kiln" fontSize={14} isAppShortcut={() => false} active focused {...props} />);
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    spawnedOpts[0]?.onData(new Uint8Array([36]));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 450));
    });
    const written = [...spawned[0].written];
    await act(async () => root.unmount());
    return written;
  };

  it("types a trusted startup command on a fresh start", async () => {
    expect(await mountWith({ startup: "npm run dev", startupTrusted: true })).toEqual(["npm run dev\r"]);
  });

  it("never types a blocked startup command", async () => {
    expect(await mountWith({ startup: "npm run dev", startupTrusted: false })).toEqual([]);
  });

  it("skips restored panes unless the setting is on", async () => {
    expect(await mountWith({ startup: "ls", restored: true })).toEqual([]);
    spawned.length = 0;
    spawnedOpts.length = 0;
    expect(await mountWith({ startup: "ls", restored: true, startupOnRestore: true })).toEqual(["ls\r"]);
  });
});

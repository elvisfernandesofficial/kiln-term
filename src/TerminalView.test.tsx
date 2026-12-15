// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const spawned: { onData: (b: Uint8Array) => void; kill: ReturnType<typeof vi.fn>; written: string[] }[] = [];

vi.mock("./pty", () => ({
  spawnPty: vi.fn(async (opts: { onData: (b: Uint8Array) => void }) => {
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
});

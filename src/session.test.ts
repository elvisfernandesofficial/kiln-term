import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { PtySession } from "./session";
import type { PtyHandle, SpawnOptions } from "./pty";

function fakeSpawn() {
  const handles: (PtyHandle & { written: string[]; killed: boolean })[] = [];
  const calls: SpawnOptions[] = [];
  let resolveLast: (() => void) | null = null;
  const spawn = (opts: SpawnOptions) => {
    calls.push(opts);
    const h = {
      id: `pty-${handles.length + 1}`,
      written: [] as string[],
      killed: false,
      write: async (d: string) => void h.written.push(d),
      resize: async () => {},
      kill: async () => void (h.killed = true),
    };
    handles.push(h);
    return new Promise<PtyHandle>((res) => (resolveLast = () => res(h)));
  };
  return { spawn, handles, calls, resolve: () => resolveLast!() };
}

const base = { cols: 80, rows: 24, onData: () => {}, onExit: () => {} };

describe("PtySession", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("queues input typed before the shell exists and sends it once ready", async () => {
    const f = fakeSpawn();
    const s = new PtySession(base, f.spawn);
    vi.runAllTimers();
    s.write("\x1b[1;1R"); // the terminal's answer to a cursor query
    s.write("a");
    expect(f.handles[0].written).toEqual([]);
    f.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.handles[0].written).toEqual(["\x1b[1;1R", "a"]);
    s.write("b");
    expect(f.handles[0].written).toEqual(["\x1b[1;1R", "a", "b"]);
  });

  it("never spawns when disposed before the deferred start (StrictMode first mount)", () => {
    const f = fakeSpawn();
    const s = new PtySession(base, f.spawn);
    s.dispose();
    vi.runAllTimers();
    expect(f.calls.length).toBe(0);
  });

  it("kills only its own shell, and kills it if it was disposed while spawning", async () => {
    const f = fakeSpawn();
    const kills: string[] = [];
    const s = new PtySession({ ...base, onKill: (id, why) => kills.push(`${id}:${why}`) }, f.spawn);
    vi.runAllTimers();
    s.dispose();
    f.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.handles[0].killed).toBe(true);
    expect(kills).toEqual(["pty-1:disposed-before-ready"]);
  });

  it("ignores output after dispose and reports the first output once", async () => {
    const f = fakeSpawn();
    const data = vi.fn();
    const first = vi.fn();
    const s = new PtySession({ ...base, onData: data, onFirstOutput: first }, f.spawn);
    vi.runAllTimers();
    f.calls[0].onData(new Uint8Array([1]));
    f.calls[0].onData(new Uint8Array([2]));
    expect(first).toHaveBeenCalledTimes(1);
    expect(s.hasOutput).toBe(true);
    s.dispose();
    f.calls[0].onData(new Uint8Array([3]));
    expect(data).toHaveBeenCalledTimes(2);
  });

  it("uses the latest size when the shell starts", () => {
    const f = fakeSpawn();
    const s = new PtySession(base, f.spawn);
    s.resize(120, 40);
    vi.runAllTimers();
    expect(f.calls[0].cols).toBe(120);
    expect(f.calls[0].rows).toBe(40);
  });

  it("marks the session exited and drops later input", async () => {
    const f = fakeSpawn();
    const onExit = vi.fn();
    const s = new PtySession({ ...base, onExit }, f.spawn);
    vi.runAllTimers();
    f.resolve();
    await vi.advanceTimersByTimeAsync(0);
    f.calls[0].onExit(0);
    expect(onExit).toHaveBeenCalledWith(0);
    expect(s.isExited).toBe(true);
    s.write("x");
    expect(f.handles[0].written).toEqual([]);
  });

  it("types the startup command once the shell goes quiet, and only once", async () => {
    const f = fakeSpawn();
    const sent = vi.fn();
    new PtySession({ ...base, startup: "ls\r", onStartupSent: sent }, f.spawn);
    vi.runAllTimers();
    f.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.handles[0].written).toEqual([]); // waits for the shell to print something
    f.calls[0].onData(new Uint8Array([65]));
    await vi.advanceTimersByTimeAsync(200);
    f.calls[0].onData(new Uint8Array([66])); // still printing: the wait restarts
    await vi.advanceTimersByTimeAsync(200);
    expect(f.handles[0].written).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(f.handles[0].written).toEqual(["ls\r"]);
    f.calls[0].onData(new Uint8Array([67]));
    await vi.advanceTimersByTimeAsync(5000);
    expect(f.handles[0].written).toEqual(["ls\r"]);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("types the startup command anyway if the shell never goes quiet or silent", async () => {
    const f = fakeSpawn();
    new PtySession({ ...base, startup: "ls\r" }, f.spawn);
    vi.runAllTimers();
    f.resolve();
    await vi.advanceTimersByTimeAsync(4100);
    expect(f.handles[0].written).toEqual(["ls\r"]);
  });

  it("does not type a startup command into a shell that was disposed or exited", async () => {
    const f = fakeSpawn();
    const s = new PtySession({ ...base, startup: "ls\r" }, f.spawn);
    vi.runAllTimers();
    f.resolve();
    await vi.advanceTimersByTimeAsync(0);
    f.calls[0].onData(new Uint8Array([65]));
    s.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(f.handles[0].written).toEqual([]);
  });

  it("sends nothing extra when there is no startup command", async () => {
    const f = fakeSpawn();
    new PtySession(base, f.spawn);
    vi.runAllTimers();
    f.resolve();
    await vi.advanceTimersByTimeAsync(0);
    f.calls[0].onData(new Uint8Array([65]));
    await vi.advanceTimersByTimeAsync(5000);
    expect(f.handles[0].written).toEqual([]);
  });
});

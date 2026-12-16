import { describe, expect, it } from "vitest";
import { gpuDetail, busySummary, orderGroups, depths, formatBytes, formatPct, paneLabel, percent, type KilnGroup } from "./procs";
import type { Workspace } from "./state";

const leaf = (id: string) => ({ kind: "leaf" as const, id });
const ws = (): Workspace[] => [
  {
    id: "w1", name: "API", createdAt: 0, activeTabId: "t1",
    tabs: [
      { id: "t1", title: "server", focusedPane: "p1", root: leaf("p1") },
      { id: "t2", title: "logs", focusedPane: "p2", root: { kind: "split", id: "s", dir: "row", ratio: 0.5, a: leaf("p2"), b: leaf("p3") } },
    ],
  },
];

describe("processes panel helpers", () => {
  it("formats sizes and percentages", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 ** 3)).toBe("5.0 GB");
    expect(formatBytes(NaN)).toBe("–");
    expect(formatPct(0.04)).toBe("0.0%");
    expect(formatPct(42.6)).toBe("43%");
    expect(percent(5, 0)).toBe(0);
    expect(percent(5, 10)).toBe(50);
  });

  it("names the pane a process belongs to", () => {
    expect(paneLabel(ws(), "p1")).toEqual({ workspace: "API", tab: "server", pane: null });
    expect(paneLabel(ws(), "p3")).toEqual({ workspace: "API", tab: "logs", pane: "Pane 2" });
    expect(paneLabel(ws(), "gone")).toBeNull();
  });

  it("indents children below the shell", () => {
    const procs = [
      { pid: 1, parent: 0, name: "bash", cpu: 0, mem: 0 },
      { pid: 2, parent: 1, name: "npm", cpu: 0, mem: 0 },
      { pid: 3, parent: 2, name: "node", cpu: 0, mem: 0 },
    ];
    const d = depths(procs);
    expect([d.get(1), d.get(2), d.get(3)]).toEqual([0, 1, 2]);
  });

  it("summarises what is running, ignoring console helpers", () => {
    const g: KilnGroup = {
      ptyId: "x", pid: 1, busy: true,
      procs: [
        { pid: 1, parent: null, name: "pwsh.exe", cpu: 0, mem: 0 },
        { pid: 2, parent: 1, name: "conhost.exe", cpu: 0, mem: 0 },
        { pid: 3, parent: 1, name: "node.exe", cpu: 0, mem: 0 },
      ],
    };
    expect(busySummary(g)).toBe("node.exe");
  });

  it("lists terminals in the order they appear in the app", () => {
    const g = (ptyId: string): KilnGroup => ({ ptyId, pid: 1, procs: [], busy: false });
    const owner: Record<string, string> = { a: "p3", b: "p1", c: "p2" };
    const sorted = orderGroups(ws(), [g("a"), g("zzz"), g("b"), g("c")], (id) => owner[id]).map((x) => x.ptyId);
    expect(sorted).toEqual(["b", "c", "a", "zzz"]);
  });

  it("describes a GPU with whatever the driver reports", () => {
    expect(gpuDetail({ name: "x", usage: 12.4, memUsed: 1024 ** 3, memTotal: 4 * 1024 ** 3 })).toBe("12% busy · 1.0 GB of 4.0 GB video memory");
    expect(gpuDetail({ name: "x", usage: null, memUsed: null, memTotal: null })).toBe("no live numbers from the driver");
  });
});

import { describe, expect, it } from "vitest";
import { busyPanes, procLabel } from "./running";
import { newWorkspace } from "./state";
import type { Leaf } from "./panes";

describe("busyPanes", () => {
  it("reports only panes with programs, capped at three lines", () => {
    const ws = newWorkspace("w");
    const leaf = ws.tabs[0].root as Leaf;
    const p = (n: string) => ({ pid: 1, name: n, cmd: `${n} --x` });
    const ptys = new Map([[leaf.id, "pty1"]]);
    expect(busyPanes(ws, ptys, new Map())).toEqual([]);
    const got = busyPanes(ws, ptys, new Map([["pty1", [p("a"), p("b"), p("c"), p("d"), p("e")]]]));
    expect(got).toHaveLength(1);
    expect(got[0].lines).toEqual(["a --x", "b --x", "c --x", "and 2 more"]);
  });

  it("ignores panes with no live shell and flags SSH sessions", () => {
    const ws = newWorkspace("w");
    const leaf = ws.tabs[0].root as Leaf;
    leaf.ssh = { host: "box", user: "me" };
    expect(busyPanes(ws, new Map(), new Map())).toEqual([]);
    const got = busyPanes(ws, new Map([[leaf.id, "p"]]), new Map());
    expect(got[0].lines[0]).toMatch(/^SSH session to /);
  });

  it("shortens long command lines", () => {
    expect(procLabel({ name: "x", cmd: "y".repeat(200) }).length).toBe(70);
    expect(procLabel({ name: "node", cmd: "" })).toBe("node");
  });
});

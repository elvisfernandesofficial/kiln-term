import { describe, expect, it } from "vitest";
import { cloneTree, computeLayout, leaves, neighbor, removeLeaf, sanitizeNode, setRatio, splitLeaf, type Leaf, type PaneNode } from "./panes";

const leaf = (id: string, cwd?: string): Leaf => ({ kind: "leaf", id, cwd });

describe("pane tree", () => {
  it("splits and removes leaves, collapsing the parent", () => {
    let root: PaneNode = leaf("a");
    root = splitLeaf(root, "a", "row", leaf("b"), "s1");
    root = splitLeaf(root, "b", "column", leaf("c"), "s2");
    expect(leaves(root).map((l) => l.id)).toEqual(["a", "b", "c"]);
    root = removeLeaf(root, "b")!;
    expect(root).toMatchObject({ kind: "split", id: "s1", a: { id: "a" }, b: { id: "c" } });
    root = removeLeaf(root, "c")!;
    expect(root).toMatchObject({ kind: "leaf", id: "a" });
    expect(removeLeaf(root, "a")).toBeNull();
  });

  it("clamps ratios and lays out rectangles", () => {
    let root = splitLeaf(leaf("a"), "a", "row", leaf("b"), "s");
    root = setRatio(root, "s", 0.01);
    expect((root as { ratio: number }).ratio).toBe(0.1);
    root = setRatio(root, "s", 0.25);
    const { panes, dividers } = computeLayout(root);
    expect(panes.get("a")).toEqual({ x: 0, y: 0, w: 0.25, h: 1 });
    expect(panes.get("b")).toEqual({ x: 0.25, y: 0, w: 0.75, h: 1 });
    expect(dividers).toHaveLength(1);
  });

  it("finds neighbours in a mixed layout", () => {
    // a | (b over c)
    let root = splitLeaf(leaf("a"), "a", "row", leaf("b"), "s1");
    root = splitLeaf(root, "b", "column", leaf("c"), "s2");
    expect(neighbor(root, "a", "right")).toBe("b");
    expect(neighbor(root, "b", "down")).toBe("c");
    expect(neighbor(root, "c", "up")).toBe("b");
    expect(neighbor(root, "c", "left")).toBe("a");
    expect(neighbor(root, "a", "left")).toBeNull();
    expect(neighbor(root, "a", "up")).toBeNull();
  });

  it("sanitizes saved trees", () => {
    expect(sanitizeNode(null)).toBeNull();
    expect(sanitizeNode({ kind: "leaf", id: "x", cwd: 5 })).toEqual({ kind: "leaf", id: "x", cwd: undefined });
    const dup = { kind: "split", id: "s", dir: "row", ratio: 0.5, a: { kind: "leaf", id: "x" }, b: { kind: "leaf", id: "x" } };
    expect(sanitizeNode(dup)).toMatchObject({ kind: "leaf", id: "x" });
    const odd = { kind: "split", id: "s", dir: "row", ratio: 7, a: { kind: "leaf", id: "x" }, b: { kind: "leaf", id: "y" } };
    expect(sanitizeNode(odd)).toMatchObject({ ratio: 0.9 });
  });

  it("clones with fresh ids", () => {
    const root = splitLeaf(leaf("a", "/x"), "a", "row", leaf("b"), "s");
    let n = 0;
    const { root: copy, idMap } = cloneTree(root, () => `n${n++}`);
    expect(leaves(copy).map((l) => l.id)).toEqual(["n1", "n2"]);
    expect(idMap.get("a")).toBe("n1");
    expect(leaves(copy)[0].cwd).toBe("/x");
  });
});

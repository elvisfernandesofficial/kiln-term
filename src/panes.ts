/** Pure helpers for the split-pane tree that lives inside each tab. */
import { cleanCwd } from "./cwd";
import { sanitizePaneArt } from "./art";
import { cleanStartup } from "./startup";
import { cleanTarget, type SshTarget } from "./ssh";
import { remapApi, sanitizeApi, type ApiPane } from "./api";

export type SplitDir = "row" | "column";
export type FocusDir = "left" | "right" | "up" | "down";

export interface Leaf {
  kind: "leaf";
  id: string;
  /** Last known working directory of this pane's shell. */
  cwd?: string;
  /** Shell id (see shells.ts). Unset means the default shell. */
  shell?: string;
  /** Command typed into the shell when it starts (see startup.ts). */
  startup?: string;
  /** Set when this pane is an SSH connection instead of a local shell. */
  ssh?: SshTarget;
  /** Line-art background id from art.ts, or "none" to hide the workspace's one. */
  art?: string;
  /** Set when this pane is an API client instead of a terminal (see api.ts). */
  api?: ApiPane;
}

export interface Split {
  kind: "split";
  id: string;
  /** "row" puts the panes side by side, "column" stacks them. */
  dir: SplitDir;
  /** Share of the space given to `a` (0..1). */
  ratio: number;
  a: PaneNode;
  b: PaneNode;
}

export type PaneNode = Leaf | Split;

export const MIN_RATIO = 0.1;
const MAX_DEPTH = 16;

export const clampRatio = (r: number): number => Math.min(1 - MIN_RATIO, Math.max(MIN_RATIO, r));

export function leaves(node: PaneNode): Leaf[] {
  return node.kind === "leaf" ? [node] : [...leaves(node.a), ...leaves(node.b)];
}

export function findLeaf(node: PaneNode, id: string): Leaf | undefined {
  return leaves(node).find((l) => l.id === id);
}

export function findSplit(node: PaneNode, id: string): Split | undefined {
  if (node.kind === "leaf") return undefined;
  if (node.id === id) return node;
  return findSplit(node.a, id) ?? findSplit(node.b, id);
}

/** Replace the leaf `id` by a split holding it and `fresh` (placed second). */
export function splitLeaf(node: PaneNode, id: string, dir: SplitDir, fresh: Leaf, splitId: string): PaneNode {
  if (node.kind === "leaf") {
    return node.id === id ? { kind: "split", id: splitId, dir, ratio: 0.5, a: node, b: fresh } : node;
  }
  const a = splitLeaf(node.a, id, dir, fresh, splitId);
  const b = a === node.a ? splitLeaf(node.b, id, dir, fresh, splitId) : node.b;
  return a === node.a && b === node.b ? node : { ...node, a, b };
}

/** Remove a leaf; its sibling takes the parent's place. Null if it was the only pane. */
export function removeLeaf(node: PaneNode, id: string): PaneNode | null {
  if (node.kind === "leaf") return node.id === id ? null : node;
  const a = removeLeaf(node.a, id);
  const b = removeLeaf(node.b, id);
  if (a === null) return b;
  if (b === null) return a;
  return a === node.a && b === node.b ? node : { ...node, a, b };
}

export function mapLeaf(node: PaneNode, id: string, fn: (l: Leaf) => Leaf): PaneNode {
  if (node.kind === "leaf") return node.id === id ? fn(node) : node;
  const a = mapLeaf(node.a, id, fn);
  const b = mapLeaf(node.b, id, fn);
  return a === node.a && b === node.b ? node : { ...node, a, b };
}

export function setRatio(node: PaneNode, splitId: string, ratio: number): PaneNode {
  if (node.kind === "leaf") return node;
  if (node.id === splitId) {
    const r = clampRatio(ratio);
    return r === node.ratio ? node : { ...node, ratio: r };
  }
  const a = setRatio(node.a, splitId, ratio);
  const b = setRatio(node.b, splitId, ratio);
  return a === node.a && b === node.b ? node : { ...node, a, b };
}

/** Deep copy with fresh ids; returns the old-id -> new-id map for leaves. */
export function cloneTree(node: PaneNode, newId: () => string, idMap = new Map<string, string>()): { root: PaneNode; idMap: Map<string, string> } {
  const go = (n: PaneNode): PaneNode => {
    if (n.kind === "leaf") {
      const id = newId();
      idMap.set(n.id, id);
      return { ...n, id, ...(n.api ? { api: remapApi(n.api, true) } : {}) };
    }
    return { ...n, id: newId(), a: go(n.a), b: go(n.b) };
  };
  return { root: go(node), idMap };
}

/** Validate a tree read from disk; returns null if unusable. */
export function sanitizeNode(raw: unknown, seen = new Set<string>(), depth = 0): PaneNode | null {
  if (!raw || typeof raw !== "object" || depth > MAX_DEPTH) return null;
  const n = raw as Record<string, unknown>;
  if (typeof n.id !== "string" || seen.has(n.id)) return null;
  if (n.kind === "leaf") {
    seen.add(n.id);
    // An API pane has no shell, so none of the terminal fields apply.
    const api = sanitizeApi(n.api);
    if (api) return { kind: "leaf", id: n.id, api, art: sanitizePaneArt(n.art) };
    return {
      kind: "leaf",
      id: n.id,
      cwd: cleanCwd(n.cwd) ?? undefined,
      shell: typeof n.shell === "string" && n.shell && n.shell.length < 512 ? n.shell : undefined,
      startup: cleanStartup(n.startup),
      ssh: cleanTarget(n.ssh) ?? undefined,
      art: sanitizePaneArt(n.art),
    };
  }
  if (n.kind === "split" && (n.dir === "row" || n.dir === "column")) {
    seen.add(n.id);
    const a = sanitizeNode(n.a, seen, depth + 1);
    const b = sanitizeNode(n.b, seen, depth + 1);
    if (!a || !b) return a ?? b;
    const ratio = typeof n.ratio === "number" && Number.isFinite(n.ratio) ? clampRatio(n.ratio) : 0.5;
    return { kind: "split", id: n.id, dir: n.dir, ratio, a, b };
  }
  return null;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DividerLayout {
  splitId: string;
  dir: SplitDir;
  /** Position of the divider line and the span it covers, as fractions of the tab area. */
  rect: Rect;
  /** The split's own area, needed to turn pointer movement into a ratio. */
  parent: Rect;
}

export interface Layout {
  panes: Map<string, Rect>;
  dividers: DividerLayout[];
}

/** Compute every pane's rectangle (0..1 of the tab area) and the divider lines. */
export function computeLayout(root: PaneNode): Layout {
  const panes = new Map<string, Rect>();
  const dividers: DividerLayout[] = [];
  const go = (n: PaneNode, r: Rect) => {
    if (n.kind === "leaf") {
      panes.set(n.id, r);
      return;
    }
    if (n.dir === "row") {
      const wa = r.w * n.ratio;
      go(n.a, { ...r, w: wa });
      go(n.b, { x: r.x + wa, y: r.y, w: r.w - wa, h: r.h });
      dividers.push({ splitId: n.id, dir: n.dir, rect: { x: r.x + wa, y: r.y, w: 0, h: r.h }, parent: r });
    } else {
      const ha = r.h * n.ratio;
      go(n.a, { ...r, h: ha });
      go(n.b, { x: r.x, y: r.y + ha, w: r.w, h: r.h - ha });
      dividers.push({ splitId: n.id, dir: n.dir, rect: { x: r.x, y: r.y + ha, w: r.w, h: 0 }, parent: r });
    }
  };
  go(root, { x: 0, y: 0, w: 1, h: 1 });
  return { panes, dividers };
}

/** The pane to focus when moving in a direction, or null at the edge. */
export function neighbor(root: PaneNode, fromId: string, dir: FocusDir): string | null {
  const { panes } = computeLayout(root);
  const from = panes.get(fromId);
  if (!from) return null;
  const eps = 1e-6;
  const horizontal = dir === "left" || dir === "right";
  const overlap = (r: Rect) =>
    horizontal
      ? Math.min(from.y + from.h, r.y + r.h) - Math.max(from.y, r.y)
      : Math.min(from.x + from.w, r.x + r.w) - Math.max(from.x, r.x);
  let best: { id: string; gap: number; ov: number } | null = null;
  for (const [id, r] of panes) {
    if (id === fromId) continue;
    const gap =
      dir === "right" ? r.x - (from.x + from.w)
      : dir === "left" ? from.x - (r.x + r.w)
      : dir === "down" ? r.y - (from.y + from.h)
      : from.y - (r.y + r.h);
    const ov = overlap(r);
    if (gap < -eps || ov <= eps) continue;
    if (!best || gap < best.gap - eps || (Math.abs(gap - best.gap) <= eps && ov > best.ov)) best = { id, gap, ov };
  }
  return best?.id ?? null;
}

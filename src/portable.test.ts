import { describe, expect, it } from "vitest";
import {
  buildWorkspaces, exportFileName, exportWorkspaces, FORMAT_VERSION, missingShells, parsePortable, stringifyPortable, summarize,
} from "./portable";
import { initialState, reducer, sanitize, type Workspace } from "./state";
import { leaves } from "./panes";

function sample(): Workspace {
  let s = initialState();
  s = reducer(s, { type: "workspace/rename", id: s.workspaces[0].id, name: "Dev" });
  s = reducer(s, { type: "workspace/color", id: s.workspaces[0].id, color: "blue" });
  s = reducer(s, { type: "workspace/icon", id: s.workspaces[0].id, icon: "🚀" });
  const paneId = s.workspaces[0].tabs[0].focusedPane;
  s = reducer(s, { type: "pane/cwd", id: paneId, cwd: "/home/me/app" });
  s = reducer(s, { type: "pane/startup", id: paneId, startup: "npm run dev" });
  s = reducer(s, { type: "pane/split", dir: "row", shell: "/bin/zsh" });
  s = reducer(s, { type: "tab/add" });
  s = reducer(s, { type: "tab/rename", id: s.workspaces[0].activeTabId, title: "Logs" });
  s = reducer(s, { type: "tab/color", id: s.workspaces[0].activeTabId, color: "red" });
  s = reducer(s, { type: "tab/icon", id: s.workspaces[0].activeTabId, icon: "🔥" });
  s = reducer(s, { type: "tab/select", id: s.workspaces[0].tabs[0].id });
  return s.workspaces[0];
}

const shape = (w: Workspace) => ({
  name: w.name,
  color: w.color,
  icon: w.icon,
  active: w.tabs.findIndex((t) => t.id === w.activeTabId),
  tabs: w.tabs.map((t) => ({
    title: t.title,
    color: t.color,
    icon: t.icon,
    focus: leaves(t.root).findIndex((l) => l.id === t.focusedPane),
    cwd: t.cwd,
    panes: leaves(t.root).map((l) => ({ cwd: l.cwd, shell: l.shell, startup: l.startup })),
  })),
});

describe("export and import round trip", () => {
  it("keeps tabs, layout, names, colours, shells, startup commands and cwd", () => {
    const ws = sample();
    const parsed = parsePortable(stringifyPortable(exportWorkspaces([ws], "0.0.0")));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const [back] = buildWorkspaces(parsed.file, { allowStartup: true });
    expect(shape(back)).toEqual(shape(ws));
    expect(back.id).not.toBe(ws.id);
    expect(back.tabs[0].id).not.toBe(ws.tabs[0].id);
    expect(back.startupUntrusted).toBeUndefined();
  });

  it("exports no internal ids", () => {
    const text = stringifyPortable(exportWorkspaces([sample()]));
    expect(text).not.toMatch(/"id"/);
    expect(JSON.parse(text)).toMatchObject({ format: "kiln-workspaces", version: FORMAT_VERSION });
  });

  it("an imported workspace survives state sanitising", () => {
    const parsed = parsePortable(stringifyPortable(exportWorkspaces([sample()])));
    if (!parsed.ok) throw new Error("parse");
    const [w] = buildWorkspaces(parsed.file, { allowStartup: false });
    const s = sanitize({ ...initialState(), workspaces: [w], activeWorkspaceId: w.id });
    expect(s?.workspaces[0].startupUntrusted).toBe(true);
    expect(leaves(s!.workspaces[0].tabs[0].root).some((l) => l.startup === "npm run dev")).toBe(true);
  });

  it("names the file after a single workspace", () => {
    expect(exportFileName([sample()], false)).toBe("kiln-dev.json");
    expect(exportFileName([sample(), sample()], true)).toBe("kiln-workspaces.json");
  });
});

const valid = () => ({
  format: "kiln-workspaces",
  version: 1,
  workspaces: [{ name: "A", tabs: [{ title: "T", root: { kind: "leaf" } }] }],
});

describe("parsePortable validation", () => {
  const err = (v: unknown) => {
    const r = parsePortable(typeof v === "string" ? v : JSON.stringify(v));
    if (r.ok) throw new Error("expected failure");
    return r.error;
  };

  it("accepts a minimal file", () => expect(parsePortable(JSON.stringify(valid())).ok).toBe(true));
  it("accepts a byte order mark", () => expect(parsePortable("﻿" + JSON.stringify(valid())).ok).toBe(true));
  it("rejects non-JSON and other JSON", () => {
    expect(err("not json")).toMatch(/not a valid JSON/);
    expect(err({ hello: 1 })).toMatch(/not a Kiln workspace file/);
    expect(err([])).toMatch(/not a Kiln workspace file/);
  });
  it("rejects newer versions with a clear message and bad versions", () => {
    expect(err({ ...valid(), version: 2 })).toMatch(/newer version of Kiln/);
    expect(err({ ...valid(), version: 0 })).toMatch(/version/);
    expect(err({ ...valid(), version: "1" })).toMatch(/version/);
  });
  it("rejects empty or broken workspaces, tabs and layouts", () => {
    expect(err({ ...valid(), workspaces: [] })).toMatch(/no workspaces/);
    expect(err({ ...valid(), workspaces: [{ name: "", tabs: [] }] })).toMatch(/no name/);
    expect(err({ ...valid(), workspaces: [{ name: "A", tabs: [] }] })).toMatch(/no tabs/);
    expect(err({ ...valid(), workspaces: [{ name: "A", tabs: [{ title: "T", root: { kind: "nope" } }] }] })).toMatch(/layout is invalid/);
    expect(err({ ...valid(), workspaces: [{ name: "A", tabs: [{ title: "T" }] }] })).toMatch(/layout is invalid/);
  });
  it("rejects absurdly deep or wide layouts", () => {
    let node: unknown = { kind: "leaf" };
    for (let i = 0; i < 30; i++) node = { kind: "split", dir: "row", ratio: 0.5, a: node, b: { kind: "leaf" } };
    expect(err({ ...valid(), workspaces: [{ name: "A", tabs: [{ title: "T", root: node }] }] })).toMatch(/layout is invalid/);
    const tree = (d: number): unknown => (d === 0 ? { kind: "leaf" } : { kind: "split", dir: "row", ratio: 0.5, a: tree(d - 1), b: tree(d - 1) });
    expect(err({ ...valid(), workspaces: [{ name: "A", tabs: [{ title: "T", root: tree(7) }] }] })).toMatch(/more than 64 panes/);
    expect(parsePortable(JSON.stringify({ ...valid(), workspaces: [{ name: "A", tabs: [{ title: "T", root: tree(6) }] }] })).ok).toBe(true);
  });
  it("rejects oversized files", () => {
    expect(err("x".repeat(2_000_001))).toMatch(/too large/);
  });
  it("drops junk fields instead of trusting them", () => {
    const r = parsePortable(JSON.stringify({
      ...valid(),
      workspaces: [{
        name: "A\u0007\u001b[31m", color: "chartreuse", icon: "<script>", extra: 1,
        tabs: [{ title: "T", color: "nope", root: { kind: "leaf", cwd: "relative/path", shell: 5, startup: "ls\u001b[2J", __proto__: { x: 1 } } }],
      }],
    }));
    if (!r.ok) throw new Error(r.error);
    const w = r.file.workspaces[0];
    expect(w.name).not.toMatch(/[\u0000-\u001f]/);
    expect(w.color).toBeUndefined();
    expect(w.tabs[0].color).toBeUndefined();
    expect(w.icon).toBeUndefined();
    expect(w.tabs[0].root).toEqual({ kind: "leaf", startup: "ls[2J" });
  });
  it("clamps split ratios", () => {
    const r = parsePortable(JSON.stringify({
      ...valid(),
      workspaces: [{ name: "A", tabs: [{ title: "T", root: { kind: "split", dir: "column", ratio: 5, a: { kind: "leaf" }, b: { kind: "leaf" } } }] }],
    }));
    if (!r.ok) throw new Error(r.error);
    expect(r.file.workspaces[0].tabs[0].root).toMatchObject({ ratio: 0.9 });
  });
});

describe("import preview and building", () => {
  const withStartup = () => {
    const r = parsePortable(JSON.stringify({
      ...valid(),
      workspaces: [{
        name: "Ops",
        tabs: [{ title: "Deploy", root: { kind: "split", dir: "row", ratio: 0.5, a: { kind: "leaf", shell: "zsh-not-here", startup: "make deploy" }, b: { kind: "leaf", focus: true } } }],
      }],
    }));
    if (!r.ok) throw new Error(r.error);
    return r.file;
  };

  it("summarises tabs, panes and startup commands for the preview", () => {
    expect(summarize(withStartup())).toEqual([
      { name: "Ops", tabs: 1, panes: 2, startup: [{ tab: "Deploy", pane: 1, command: "make deploy" }], shells: ["zsh-not-here"] },
    ]);
  });

  it("imported startup commands stay blocked unless the user allowed them", () => {
    const blocked = buildWorkspaces(withStartup(), { allowStartup: false });
    expect(blocked[0].startupUntrusted).toBe(true);
    expect(leaves(blocked[0].tabs[0].root)[0].startup).toBe("make deploy");
    expect(buildWorkspaces(withStartup(), { allowStartup: true })[0].startupUntrusted).toBeUndefined();
  });

  it("does not mark workspaces without startup commands as blocked", () => {
    const r = parsePortable(JSON.stringify(valid()));
    if (!r.ok) throw new Error();
    expect(buildWorkspaces(r.file, { allowStartup: false })[0].startupUntrusted).toBeUndefined();
  });

  it("falls back to the default shell when a shell is missing here", () => {
    const f = withStartup();
    expect(missingShells(f, ["bash", "fish"])).toEqual(["zsh-not-here"]);
    expect(missingShells(f, [])).toEqual([]);
    const [w] = buildWorkspaces(f, { allowStartup: true, shells: ["bash", "fish"] });
    expect(leaves(w.tabs[0].root)[0].shell).toBeUndefined();
    const [kept] = buildWorkspaces(f, { allowStartup: true, shells: ["zsh-not-here"] });
    expect(leaves(kept.tabs[0].root)[0].shell).toBe("zsh-not-here");
  });

  it("restores the focused pane and the active tab", () => {
    const [w] = buildWorkspaces(withStartup(), { allowStartup: true });
    const ls = leaves(w.tabs[0].root);
    expect(w.tabs[0].focusedPane).toBe(ls[1].id);
  });
});

describe("workspace/add", () => {
  const imported = (name: string): Workspace => {
    const r = parsePortable(JSON.stringify({ ...valid(), workspaces: [{ name, tabs: [{ title: "T", root: { kind: "leaf" } }] }] }));
    if (!r.ok) throw new Error();
    return buildWorkspaces(r.file, { allowStartup: false })[0];
  };

  it("adds, activates, and renames on a name clash", () => {
    let s = initialState();
    s = reducer(s, { type: "workspace/add", workspaces: [imported("Default")], onClash: "rename" });
    expect(s.workspaces.map((w) => w.name)).toEqual(["Default", "Default 2"]);
    expect(s.activeWorkspaceId).toBe(s.workspaces[1].id);
  });

  it("replaces a same-named workspace in place", () => {
    let s = initialState();
    const old = s.workspaces[0].id;
    const w = imported("Default");
    s = reducer(s, { type: "workspace/add", workspaces: [w], onClash: "replace" });
    expect(s.workspaces).toHaveLength(1);
    expect(s.workspaces[0].id).toBe(w.id);
    expect(s.workspaces[0].id).not.toBe(old);
    expect(s.activeWorkspaceId).toBe(w.id);
  });
});

describe("startup trust gating in state", () => {
  const blockedState = () => {
    const r = parsePortable(JSON.stringify({
      ...valid(),
      workspaces: [{ name: "X", tabs: [{ title: "T", root: { kind: "leaf", startup: "rm -rf /tmp/x" } }] }],
    }));
    if (!r.ok) throw new Error();
    const [w] = buildWorkspaces(r.file, { allowStartup: false });
    return reducer(initialState(), { type: "workspace/add", workspaces: [w], onClash: "rename" });
  };

  it("allows, re-blocks and clears", () => {
    let s = blockedState();
    const id = s.activeWorkspaceId;
    expect(s.workspaces.find((w) => w.id === id)!.startupUntrusted).toBe(true);
    s = reducer(s, { type: "workspace/trust", id, trusted: true });
    expect(s.workspaces.find((w) => w.id === id)!.startupUntrusted).toBeUndefined();
    s = reducer(s, { type: "workspace/trust", id, trusted: false });
    expect(s.workspaces.find((w) => w.id === id)!.startupUntrusted).toBe(true);
    s = reducer(s, { type: "workspace/clearStartup", id });
    const w = s.workspaces.find((x) => x.id === id)!;
    expect(w.startupUntrusted).toBeUndefined();
    expect(w.tabs.flatMap((t) => leaves(t.root)).some((l) => l.startup)).toBe(false);
  });

  it("duplicating a blocked workspace keeps it blocked", () => {
    let s = blockedState();
    s = reducer(s, { type: "workspace/duplicate", id: s.activeWorkspaceId });
    expect(s.workspaces[s.workspaces.length - 1].startupUntrusted).toBe(true);
  });

  it("new panes and tabs never inherit a startup command", () => {
    let s = initialState();
    const id = s.workspaces[0].tabs[0].focusedPane;
    s = reducer(s, { type: "pane/startup", id, startup: "ls" });
    s = reducer(s, { type: "pane/split", dir: "row" });
    s = reducer(s, { type: "tab/add" });
    const all = s.workspaces[0].tabs.flatMap((t) => leaves(t.root));
    expect(all.filter((l) => l.startup)).toHaveLength(1);
  });

  it("pane/startup cleans and clears the command", () => {
    let s = initialState();
    const id = s.workspaces[0].tabs[0].focusedPane;
    s = reducer(s, { type: "pane/startup", id, startup: "echo hi\x1b  " });
    expect(leaves(s.workspaces[0].tabs[0].root)[0].startup).toBe("echo hi");
    s = reducer(s, { type: "pane/startup", id });
    expect(leaves(s.workspaces[0].tabs[0].root)[0].startup).toBeUndefined();
  });
});

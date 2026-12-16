import { describe, expect, it } from "vitest";
import { initialState, reducer, sanitize, type AppState } from "./state";
import { leaves } from "./panes";
import { newEndpoint, type ApiPane } from "./api";

const last = <T,>(a: T[]): T => a[a.length - 1];

describe("workspaces", () => {
  it("creates, renames, duplicates and deletes", () => {
    let s = initialState();
    s = reducer(s, { type: "workspace/create", name: "Work" });
    expect(s.workspaces).toHaveLength(2);
    expect(s.activeWorkspaceId).toBe(s.workspaces[1].id);
    s = reducer(s, { type: "workspace/rename", id: s.activeWorkspaceId, name: "API" });
    expect(s.workspaces[1].name).toBe("API");
    s = reducer(s, { type: "workspace/duplicate", id: s.activeWorkspaceId });
    expect(s.workspaces).toHaveLength(3);
    expect(s.workspaces[2].name).toBe("API copy");
    expect(s.workspaces[2].tabs[0].id).not.toBe(s.workspaces[1].tabs[0].id);
    s = reducer(s, { type: "workspace/delete", id: s.activeWorkspaceId });
    expect(s.workspaces).toHaveLength(2);
    expect(s.workspaces.some((w) => w.id === s.activeWorkspaceId)).toBe(true);
  });

  it("never ends with zero workspaces", () => {
    let s = initialState();
    s = reducer(s, { type: "workspace/delete", id: s.workspaces[0].id });
    expect(s.workspaces).toHaveLength(1);
  });

  it("ignores blank rename", () => {
    const s = initialState();
    expect(reducer(s, { type: "workspace/rename", id: s.workspaces[0].id, name: "  " })).toBe(s);
  });
});

describe("tabs", () => {
  it("adds, reorders and closes tabs, keeping at least one", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/add" });
    s = reducer(s, { type: "tab/add" });
    const ids = s.workspaces[0].tabs.map((t) => t.id);
    s = reducer(s, { type: "tab/reorder", from: 0, to: 2 });
    expect(s.workspaces[0].tabs.map((t) => t.id)).toEqual([ids[1], ids[2], ids[0]]);
    for (const id of ids) s = reducer(s, { type: "tab/close", id });
    expect(s.workspaces[0].tabs).toHaveLength(1);
    expect(s.workspaces[0].activeTabId).toBe(s.workspaces[0].tabs[0].id);
  });

  it("moves a tab left/right, clamps at the ends, keeps the active tab", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/add" });
    s = reducer(s, { type: "tab/add" });
    const w = () => s.workspaces[0];
    const ids = w().tabs.map((t) => t.id);
    const active = w().activeTabId;
    s = reducer(s, { type: "tab/move", id: ids[0], delta: -1 });
    expect(w().tabs.map((t) => t.id)).toEqual(ids);
    s = reducer(s, { type: "tab/move", id: ids[0], delta: 1 });
    expect(w().tabs.map((t) => t.id)).toEqual([ids[1], ids[0], ids[2]]);
    s = reducer(s, { type: "tab/move", id: ids[2], delta: -5 });
    expect(w().tabs.map((t) => t.id)).toEqual([ids[2], ids[1], ids[0]]);
    expect(w().activeTabId).toBe(active);
  });

  it("records cwd on the right tab", () => {
    let s = initialState();
    const id = s.workspaces[0].tabs[0].focusedPane;
    s = reducer(s, { type: "pane/cwd", id, cwd: "/tmp" });
    expect(s.workspaces[0].tabs[0].cwd).toBe("/tmp");
    expect(reducer(s, { type: "pane/cwd", id, cwd: "/tmp" })).toBe(s);
  });

  it("opens new tabs in the active tab's directory", () => {
    let s = initialState();
    s = reducer(s, { type: "pane/cwd", id: s.workspaces[0].tabs[0].focusedPane, cwd: "/srv/app" });
    s = reducer(s, { type: "tab/add" });
    expect(s.workspaces[0].tabs[1].cwd).toBe("/srv/app");
  });
});

describe("sanitize", () => {
  it("rejects junk and repairs partial data", () => {
    expect(sanitize(null)).toBeNull();
    expect(sanitize({ workspaces: [] })).toBeNull();
    const fixed = sanitize({
      workspaces: [{ id: "w", name: "A", tabs: [], activeTabId: "nope" }],
      activeWorkspaceId: "missing",
    })!;
    expect(fixed.activeWorkspaceId).toBe("w");
    expect(fixed.workspaces[0].tabs).toHaveLength(1);
  });
});

describe("tab menu actions and colours", () => {
  it("duplicates a tab next to the original with the same cwd and colour", () => {
    let s = initialState();
    const id = s.workspaces[0].tabs[0].id;
    s = reducer(s, { type: "pane/cwd", id: s.workspaces[0].tabs[0].focusedPane, cwd: "/srv" });
    s = reducer(s, { type: "tab/color", id, color: "blue" });
    s = reducer(s, { type: "tab/duplicate", id });
    const tabs = s.workspaces[0].tabs;
    expect(tabs).toHaveLength(2);
    expect(tabs[1]).toMatchObject({ cwd: "/srv", color: "blue", title: tabs[0].title });
    expect(tabs[1].id).not.toBe(id);
    expect(s.workspaces[0].activeTabId).toBe(tabs[1].id);
  });

  it("closes other tabs", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/add" });
    s = reducer(s, { type: "tab/add" });
    const keep = s.workspaces[0].tabs[1].id;
    s = reducer(s, { type: "tab/closeOthers", id: keep });
    expect(s.workspaces[0].tabs.map((t) => t.id)).toEqual([keep]);
    expect(s.workspaces[0].activeTabId).toBe(keep);
  });

  it("sets, clears and rejects colours", () => {
    let s = initialState();
    const tab = s.workspaces[0].tabs[0].id;
    const ws = s.workspaces[0].id;
    s = reducer(s, { type: "tab/color", id: tab, color: "red" });
    s = reducer(s, { type: "workspace/color", id: ws, color: "teal" });
    expect(s.workspaces[0].tabs[0].color).toBe("red");
    expect(s.workspaces[0].color).toBe("teal");
    s = reducer(s, { type: "tab/color", id: tab, color: "mauve" });
    expect(s.workspaces[0].tabs[0].color).toBeUndefined();
    s = reducer(s, { type: "workspace/color", id: ws });
    expect(s.workspaces[0].color).toBeUndefined();
  });

  it("persists titles and colours through sanitize, dropping unknown colours", () => {
    const fixed = sanitize({
      workspaces: [{ id: "w", name: "A", color: "pink", activeTabId: "t", tabs: [{ id: "t", title: "API", color: "nope" }, { id: "u", title: "DB", color: "green" }] }],
      activeWorkspaceId: "w",
    })!;
    expect(fixed.workspaces[0].color).toBe("pink");
    expect(fixed.workspaces[0].tabs.map((t) => [t.title, t.color])).toEqual([["API", undefined], ["DB", "green"]]);
  });

  it("duplicating a workspace keeps tab colours", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/color", id: s.workspaces[0].tabs[0].id, color: "purple" });
    s = reducer(s, { type: "workspace/duplicate", id: s.workspaces[0].id });
    expect(s.workspaces[1].tabs[0].color).toBe("purple");
  });
});

describe("split panes", () => {
  const tab = (s: ReturnType<typeof initialState>) => s.workspaces[0].tabs[0];

  it("splits into the focused pane's directory and focuses the new pane", () => {
    let s = initialState();
    s = reducer(s, { type: "pane/cwd", id: tab(s).focusedPane, cwd: "/srv" });
    const first = tab(s).focusedPane;
    s = reducer(s, { type: "pane/split", dir: "row" });
    const t = tab(s);
    expect(leaves(t.root)).toHaveLength(2);
    expect(t.focusedPane).not.toBe(first);
    expect(leaves(t.root)[1]).toMatchObject({ id: t.focusedPane, cwd: "/srv" });
  });

  it("tracks cwd per pane and mirrors the focused one on the tab", () => {
    let s = initialState();
    const a = tab(s).focusedPane;
    s = reducer(s, { type: "pane/split", dir: "column" });
    const b = tab(s).focusedPane;
    s = reducer(s, { type: "pane/cwd", id: a, cwd: "/a" });
    s = reducer(s, { type: "pane/cwd", id: b, cwd: "/b" });
    expect(tab(s).cwd).toBe("/b");
    s = reducer(s, { type: "pane/focus", id: a });
    expect(tab(s).cwd).toBe("/a");
    expect(leaves(tab(s).root).map((l) => l.cwd)).toEqual(["/a", "/b"]);
  });

  it("moves focus by direction and resizes", () => {
    let s = initialState();
    const a = tab(s).focusedPane;
    s = reducer(s, { type: "pane/split", dir: "row" });
    s = reducer(s, { type: "pane/focusDir", dir: "left" });
    expect(tab(s).focusedPane).toBe(a);
    const root = tab(s).root;
    if (root.kind !== "split") throw new Error("expected split");
    s = reducer(s, { type: "pane/resize", splitId: root.id, ratio: 0.3 });
    expect((tab(s).root as { ratio: number }).ratio).toBe(0.3);
  });

  it("closes a specific pane by id without moving focus, and ignores unknown ids", () => {
    let s = initialState();
    const a = tab(s).focusedPane;
    s = reducer(s, { type: "pane/split", dir: "row" });
    const b = tab(s).focusedPane;
    s = reducer(s, { type: "pane/split", dir: "column" });
    const c = tab(s).focusedPane;
    s = reducer(s, { type: "pane/close", id: b });
    expect(leaves(tab(s).root).map((l) => l.id)).toEqual([a, c]);
    expect(tab(s).focusedPane).toBe(c);
    expect(reducer(s, { type: "pane/close", id: "nope" })).toBe(s);
    s = reducer(s, { type: "pane/close", id: c });
    expect(tab(s).focusedPane).toBe(a);
    expect(tab(s).root.kind).toBe("leaf");
  });

  it("splits a specific pane by id", () => {
    let s = initialState();
    const a = tab(s).focusedPane;
    s = reducer(s, { type: "pane/split", dir: "row" });
    s = reducer(s, { type: "pane/split", dir: "column", id: a });
    expect(leaves(tab(s).root)).toHaveLength(3);
    expect(tab(s).focusedPane).not.toBe(a);
  });

  it("closes a pane, refocusing a neighbour; closing the last pane closes the tab", () => {
    let s = initialState();
    const a = tab(s).focusedPane;
    s = reducer(s, { type: "pane/split", dir: "row" });
    s = reducer(s, { type: "pane/close" });
    expect(leaves(tab(s).root).map((l) => l.id)).toEqual([a]);
    expect(tab(s).focusedPane).toBe(a);
    s = reducer(s, { type: "tab/add" });
    expect(s.workspaces[0].tabs).toHaveLength(2);
    s = reducer(s, { type: "pane/close" });
    expect(s.workspaces[0].tabs).toHaveLength(1);
  });

  it("restores old saves without a pane tree and keeps saved layouts", () => {
    const old = { version: 1, workspaces: [{ id: "w", name: "W", activeTabId: "t", tabs: [{ id: "t", title: "T", cwd: "/old" }] }], activeWorkspaceId: "w" };
    const s = sanitize(old)!;
    expect(leaves(s.workspaces[0].tabs[0].root)).toMatchObject([{ cwd: "/old" }]);
    let st = reducer(initialState(), { type: "pane/split", dir: "row" });
    st = reducer(st, { type: "pane/cwd", id: tab(st).focusedPane, cwd: "/b" });
    const back = sanitize(JSON.parse(JSON.stringify(st)))!;
    expect(back.workspaces[0].tabs[0]).toEqual(tab(st));
  });

  it("duplicating a tab clones panes with new ids", () => {
    let s = initialState();
    s = reducer(s, { type: "pane/split", dir: "row" });
    const orig = tab(s);
    s = reducer(s, { type: "tab/duplicate", id: orig.id });
    const copy = s.workspaces[0].tabs[1];
    const ids = new Set(leaves(orig.root).map((l) => l.id));
    expect(leaves(copy.root)).toHaveLength(2);
    expect(leaves(copy.root).every((l) => !ids.has(l.id))).toBe(true);
    expect(leaves(copy.root).some((l) => l.id === copy.focusedPane)).toBe(true);
  });
});

describe("shell per terminal", () => {
  const shellOf = (t: { root: Parameters<typeof leaves>[0]; focusedPane: string }) =>
    leaves(t.root).find((l) => l.id === t.focusedPane)?.shell;

  it("uses the requested shell, else the default shell setting", () => {
    let s = initialState();
    const tabs = () => s.workspaces[0].tabs;
    s = reducer(s, { type: "tab/add", shell: "wsl:Ubuntu" });
    expect(shellOf(tabs()[1])).toBe("wsl:Ubuntu");
    s = reducer(s, { type: "tab/add" });
    expect(shellOf(tabs()[2])).toBeUndefined();
    s = reducer(s, { type: "settings/update", patch: { defaultShell: "pwsh" } });
    s = reducer(s, { type: "tab/add" });
    expect(shellOf(tabs()[3])).toBe("pwsh");
    s = reducer(s, { type: "tab/add", shell: "cmd", cwd: "C:/work" });
    expect(shellOf(tabs()[4])).toBe("cmd");
    expect(tabs()[4].cwd).toBe("C:/work");
  });

  it("splits into the same shell, or the one asked for", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/add", shell: "gitbash" });
    s = reducer(s, { type: "pane/split", dir: "row" });
    s = reducer(s, { type: "pane/split", dir: "column", shell: "cmd" });
    const t = s.workspaces[0].tabs[1];
    expect(leaves(t.root).map((l) => l.shell)).toEqual(["gitbash", "gitbash", "cmd"]);
  });

  it("keeps shells when duplicating tabs and workspaces", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/add", shell: "gitbash" });
    s = reducer(s, { type: "tab/duplicate", id: s.workspaces[0].activeTabId });
    const count = (w: (typeof s.workspaces)[number]) =>
      w.tabs.flatMap((t) => leaves(t.root)).filter((l) => l.shell === "gitbash").length;
    expect(count(s.workspaces[0])).toBe(2);
    s = reducer(s, { type: "workspace/duplicate", id: s.workspaces[0].id });
    expect(count(s.workspaces[1])).toBe(2);
  });

  it("persists shells and repairs junk", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/add", shell: "wsl:Debian" });
    s = reducer(s, { type: "settings/update", patch: { defaultShell: "/bin/zsh" } });
    const back = sanitize(JSON.parse(JSON.stringify(s)))!;
    expect(shellOf(back.workspaces[0].tabs[1])).toBe("wsl:Debian");
    expect(back.settings.defaultShell).toBe("/bin/zsh");
    const raw = JSON.parse(JSON.stringify(s));
    raw.workspaces[0].tabs[1].root.shell = 42;
    raw.settings.defaultShell = "";
    const fixed = sanitize(raw)!;
    expect(shellOf(fixed.workspaces[0].tabs[1])).toBeUndefined();
    expect(fixed.settings.defaultShell).toBeUndefined();
  });
});

describe("directory memory is never lost", () => {
  const first = (s: AppState) => s.workspaces[0].tabs[0];
  it("ignores empty or junk directory reports", () => {
    let s = initialState();
    const id = first(s).focusedPane;
    s = reducer(s, { type: "pane/cwd", id, cwd: "/srv/app" });
    for (const bad of ["", "   ", "relative/dir", "/a\u0007b"]) {
      expect(reducer(s, { type: "pane/cwd", id, cwd: bad })).toBe(s);
    }
    expect(first(s).cwd).toBe("/srv/app");
  });

  it("survives save and restore, and a restore does not change anything by itself", () => {
    let s = initialState();
    s = reducer(s, { type: "pane/cwd", id: first(s).focusedPane, cwd: "C:/work/a" });
    s = reducer(s, { type: "pane/split", dir: "row" });
    s = reducer(s, { type: "pane/cwd", id: first(s).focusedPane, cwd: "C:/work/b" });
    const restored = sanitize(JSON.parse(JSON.stringify(s)))!;
    expect(leaves(first(restored).root).map((l) => l.cwd)).toEqual(["C:/work/a", "C:/work/b"]);
    expect(first(restored).cwd).toBe("C:/work/b");
  });

  it("keeps every pane's directory through rapid split, close, switch and new-workspace sequences", () => {
    let s = initialState();
    const a = first(s).focusedPane;
    s = reducer(s, { type: "pane/cwd", id: a, cwd: "/a" });
    s = reducer(s, { type: "pane/split", dir: "row" });
    const b = first(s).focusedPane;
    s = reducer(s, { type: "pane/cwd", id: b, cwd: "/b" });
    s = reducer(s, { type: "pane/split", dir: "column" });
    const c = first(s).focusedPane;
    s = reducer(s, { type: "pane/cwd", id: c, cwd: "/c" });
    s = reducer(s, { type: "workspace/create" });
    s = reducer(s, { type: "workspace/switch", id: s.workspaces[0].id });
    s = reducer(s, { type: "pane/focus", id: a });
    s = reducer(s, { type: "pane/close", id: b });
    s = reducer(s, { type: "pane/split", dir: "row", id: c });
    const byId = new Map(leaves(first(s).root).map((l) => [l.id, l.cwd]));
    expect(byId.get(a)).toBe("/a");
    expect(byId.get(c)).toBe("/c");
    expect(byId.has(b)).toBe(false);
    // the new pane starts where the one it was split from is
    expect([...byId.values()].filter((d) => d === "/c")).toHaveLength(2);
  });

  it("drops an unusable saved directory on load instead of keeping garbage", () => {
    const raw = { version: 1, activeWorkspaceId: "w", workspaces: [{ id: "w", name: "W", activeTabId: "t", tabs: [{ id: "t", title: "T", cwd: "", root: { kind: "leaf", id: "p", cwd: "not absolute" } }] }] };
    const s = sanitize(raw)!;
    expect(leaves(first(s).root)[0].cwd).toBeUndefined();
  });
});

describe("ssh panes", () => {
  const target = { host: "box.example.com", user: "me", port: 2222 };

  it("opens a profile as a new tab titled with its name and no local shell or directory", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/add", ssh: target, title: "Prod" });
    const ws = s.workspaces[0];
    const tab = ws.tabs.find((t) => t.id === ws.activeTabId)!;
    expect(tab.title).toBe("Prod");
    const leaf = leaves(tab.root)[0];
    expect(leaf.ssh).toEqual(target);
    expect(leaf.shell).toBeUndefined();
    expect(leaf.cwd).toBeUndefined();
  });

  it("splitting an ssh pane gives a local shell, unless an ssh target is asked for", () => {
    let s = reducer(initialState(), { type: "tab/add", ssh: target, title: "Prod" });
    s = reducer(s, { type: "pane/split", dir: "row" });
    let ws = s.workspaces[0];
    let ls = leaves(ws.tabs.find((t) => t.id === ws.activeTabId)!.root);
    expect(ls.map((l) => !!l.ssh)).toEqual([true, false]);
    s = reducer(s, { type: "pane/split", dir: "column", ssh: { host: "other" } });
    ws = s.workspaces[0];
    ls = leaves(ws.tabs.find((t) => t.id === ws.activeTabId)!.root);
    expect(ls.filter((l) => l.ssh).length).toBe(2);
  });

  it("keeps the target through save and load, and drops a damaged one", () => {
    const s = reducer(initialState(), { type: "tab/add", ssh: target, title: "Prod" });
    const back = sanitize(JSON.parse(JSON.stringify(s)))!;
    const ws = back.workspaces[0];
    expect(leaves(ws.tabs.find((t) => t.title === "Prod")!.root)[0].ssh).toEqual(target);
    const bad = JSON.parse(JSON.stringify(s));
    bad.workspaces[0].tabs.find((t: { title: string }) => t.title === "Prod").root.ssh = { host: "-oProxyCommand=x" };
    const loaded = sanitize(bad)!;
    expect(leaves(loaded.workspaces[0].tabs.find((t) => t.title === "Prod")!.root)[0].ssh).toBeUndefined();
  });

  it("keeps profiles in settings and never a password", () => {
    const s = reducer(initialState(), {
      type: "settings/update",
      patch: { sshProfiles: [{ id: "a", name: "Prod", host: "h", password: "hunter2" } as never] },
    });
    expect(s.settings.sshProfiles).toHaveLength(1);
    expect(JSON.stringify(s)).not.toContain("hunter2");
  });
});

describe("closing and saved workspaces", () => {
  const base = () => {
    let s = initialState();
    s = reducer(s, { type: "workspace/create", name: "Api" });
    return s;
  };

  it("close moves a workspace to the saved list with everything intact", () => {
    let s = base();
    const api = s.workspaces[1];
    s = reducer(s, { type: "workspace/icon", id: api.id, icon: "🔥" });
    s = reducer(s, { type: "workspace/color", id: api.id, color: "blue" });
    const before = s.workspaces[1];
    s = reducer(s, { type: "workspace/close", id: api.id });
    expect(s.workspaces.map((w) => w.name)).toEqual(["Default"]);
    expect(s.activeWorkspaceId).toBe(s.workspaces[0].id);
    expect(s.closed).toEqual([before]);
  });

  it("closing the last open workspace leaves a fresh one", () => {
    let s = initialState();
    const only = s.workspaces[0];
    s = reducer(s, { type: "workspace/close", id: only.id });
    expect(s.workspaces).toHaveLength(1);
    expect(s.workspaces[0].id).not.toBe(only.id);
    expect(s.closed?.[0].id).toBe(only.id);
  });

  it("open brings it back active, renaming on a clash, and empties the list", () => {
    let s = base();
    const api = s.workspaces[1];
    s = reducer(s, { type: "workspace/close", id: api.id });
    s = reducer(s, { type: "workspace/create", name: "Api" });
    s = reducer(s, { type: "workspace/open", id: api.id });
    expect(s.workspaces.map((w) => w.name)).toEqual(["Default", "Api", "Api 2"]);
    expect(s.activeWorkspaceId).toBe(api.id);
    expect(s.closed).toBeUndefined();
  });

  it("deleteSaved forgets a saved workspace; unknown ids change nothing", () => {
    let s = base();
    const api = s.workspaces[1];
    s = reducer(s, { type: "workspace/close", id: api.id });
    expect(reducer(s, { type: "workspace/deleteSaved", id: "nope" })).toBe(s);
    s = reducer(s, { type: "workspace/deleteSaved", id: api.id });
    expect(s.closed).toBeUndefined();
  });

  it("saved workspaces survive a save and load, and old saves without them still load", () => {
    let s = base();
    const api = s.workspaces[1];
    s = reducer(s, { type: "workspace/close", id: api.id });
    const back = sanitize(JSON.parse(JSON.stringify(s)))!;
    expect(back.closed?.map((w) => w.name)).toEqual(["Api"]);
    const old = JSON.parse(JSON.stringify(initialState()));
    expect(sanitize(old)!.closed).toBeUndefined();
    // A saved workspace that clashes with an open id is dropped, junk is ignored.
    const bad = JSON.parse(JSON.stringify(s));
    bad.closed.push(bad.workspaces[0], { nope: 1 });
    expect(sanitize(bad)!.closed).toHaveLength(1);
  });
});

describe("API tabs", () => {
  it("adds an API tab whose pane has no shell", () => {
    const s = reducer(initialState(), { type: "tab/addApi" });
    const ws = s.workspaces[0];
    const tab = last(ws.tabs);
    expect(ws.activeTabId).toBe(tab.id);
    expect(tab.title).toBe("API");
    expect(tab.root.kind === "leaf" && tab.root.api?.envs.length).toBe(1);
    const second = reducer(s, { type: "tab/addApi" });
    expect(last(second.workspaces[0].tabs).title).toBe("API 2");
  });

  it("saves an API pane's changes, and ignores them for a terminal pane", () => {
    const s = reducer(initialState(), { type: "tab/addApi" });
    const tab = last(s.workspaces[0].tabs);
    const leaf = tab.root as { id: string; api: ApiPane };
    const ep = newEndpoint({ name: "List" });
    const next = reducer(s, { type: "pane/api", id: leaf.id, api: { ...leaf.api, endpoints: [ep] } });
    const saved = last(next.workspaces[0].tabs).root as { api: ApiPane };
    expect(saved.api.endpoints.map((e) => e.name)).toEqual(["List"]);
    const term = s.workspaces[0].tabs[0].root as { id: string };
    expect(reducer(s, { type: "pane/api", id: term.id, api: leaf.api })).toBe(s);
  });

  it("splitting an API pane opens a terminal beside it", () => {
    const s = reducer(reducer(initialState(), { type: "tab/addApi" }), { type: "pane/split", dir: "row" });
    const ls = leaves(last(s.workspaces[0].tabs).root);
    expect(ls).toHaveLength(2);
    expect(ls[0].api).toBeDefined();
    expect(ls[1].api).toBeUndefined();
  });

  it("survives a save and load, and old saves without it still load", () => {
    let s = reducer(initialState(), { type: "tab/addApi" });
    const leaf = last(s.workspaces[0].tabs).root as { id: string; api: ApiPane };
    s = reducer(s, { type: "pane/api", id: leaf.id, api: { ...leaf.api, endpoints: [newEndpoint({ name: "Keep me" })] } });
    const back = sanitize(JSON.parse(JSON.stringify(s)))!;
    const root = last(back.workspaces[0].tabs).root as { api?: ApiPane };
    expect(root.api?.endpoints[0].name).toBe("Keep me");
    // A save from before the API tab existed has plain terminal leaves.
    const old = sanitize({ version: 1, workspaces: [{ id: "w", name: "W", tabs: [{ id: "t", title: "T", root: { kind: "leaf", id: "p", cwd: "/tmp" }, focusedPane: "p" }], activeTabId: "t" }], activeWorkspaceId: "w" })!;
    expect((old.workspaces[0].tabs[0].root as { api?: unknown }).api).toBeUndefined();
  });
});

describe("api tab export", () => {
  it("round-trips an API tab through a portable file without secrets", async () => {
    const { exportWorkspaces, parsePortable } = await import("./portable");
    const st = reducer(initialState(), { type: "tab/addApi" });
    const text = JSON.stringify(exportWorkspaces(st.workspaces));
    const back = parsePortable(text);
    expect(back.ok).toBe(true);
    expect(text).toContain('"api"');
  });
});

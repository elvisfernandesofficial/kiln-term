import { describe, expect, it } from "vitest";
import { initialState, reducer, sanitize } from "./state";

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

  it("records cwd on the right tab", () => {
    let s = initialState();
    const id = s.workspaces[0].tabs[0].id;
    s = reducer(s, { type: "tab/cwd", id, cwd: "/tmp" });
    expect(s.workspaces[0].tabs[0].cwd).toBe("/tmp");
    expect(reducer(s, { type: "tab/cwd", id, cwd: "/tmp" })).toBe(s);
  });

  it("opens new tabs in the active tab's directory", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/cwd", id: s.workspaces[0].tabs[0].id, cwd: "/srv/app" });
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
    s = reducer(s, { type: "tab/cwd", id, cwd: "/srv" });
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

describe("shell per tab", () => {
  it("uses the requested shell, else the default shell setting", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/add", shell: "wsl:Ubuntu" });
    const w = () => s.workspaces[0];
    expect(w().tabs[1].shell).toBe("wsl:Ubuntu");
    s = reducer(s, { type: "tab/add" });
    expect(w().tabs[2].shell).toBeUndefined();
    s = reducer(s, { type: "settings/update", patch: { defaultShell: "pwsh" } });
    s = reducer(s, { type: "tab/add" });
    expect(w().tabs[3].shell).toBe("pwsh");
    s = reducer(s, { type: "tab/add", shell: "cmd", cwd: "C:/work" });
    expect(w().tabs[4]).toMatchObject({ shell: "cmd", cwd: "C:/work" });
  });

  it("keeps the shell when duplicating tabs and workspaces", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/add", shell: "gitbash" });
    const id = s.workspaces[0].activeTabId;
    s = reducer(s, { type: "tab/duplicate", id });
    expect(s.workspaces[0].tabs.filter((t) => t.shell === "gitbash")).toHaveLength(2);
    s = reducer(s, { type: "workspace/duplicate", id: s.workspaces[0].id });
    expect(s.workspaces[1].tabs.filter((t) => t.shell === "gitbash")).toHaveLength(2);
  });

  it("persists the shell and repairs junk", () => {
    let s = initialState();
    s = reducer(s, { type: "tab/add", shell: "wsl:Debian" });
    s = reducer(s, { type: "settings/update", patch: { defaultShell: "/bin/zsh" } });
    const back = sanitize(JSON.parse(JSON.stringify(s)))!;
    expect(back.workspaces[0].tabs[1].shell).toBe("wsl:Debian");
    expect(back.settings.defaultShell).toBe("/bin/zsh");
    const raw = JSON.parse(JSON.stringify(s));
    raw.workspaces[0].tabs[1].shell = 42;
    raw.settings.defaultShell = "";
    const fixed = sanitize(raw)!;
    expect(fixed.workspaces[0].tabs[1].shell).toBeUndefined();
    expect(fixed.settings.defaultShell).toBeUndefined();
  });
});

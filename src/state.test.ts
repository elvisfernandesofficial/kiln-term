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

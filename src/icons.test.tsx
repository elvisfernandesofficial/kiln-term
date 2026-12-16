// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { EMOJI, ICONS, ICON_CATEGORIES, ICON_IDS, Icon, sanitizeIcon, searchIcons } from "./icons";
import { IconPicker } from "./IconPicker";
import { contrast } from "./colors";
import { themes } from "./themes";
import { initialState, reducer, sanitize } from "./state";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mount(el: React.ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(el));
  return { host, unmount: () => { act(() => root.unmount()); host.remove(); } };
}

describe("sanitizeIcon", () => {
  it("accepts built-in ids and single emoji", () => {
    expect(sanitizeIcon("rocket")).toBe("rocket");
    expect(sanitizeIcon("🔥")).toBe("🔥");
    expect(sanitizeIcon(" 🛠️ ")).toBe("🛠️");
    expect(sanitizeIcon("🇧🇷")).toBe("🇧🇷");
    expect(sanitizeIcon("👩‍💻")).toBe("👩‍💻");
  });
  it("rejects everything else", () => {
    for (const v of ["", "nope", "abc", "🔥🔥", "🔥a", 5, null, undefined, {}, "constructor", "<svg>"])
      expect(sanitizeIcon(v)).toBeUndefined();
  });
  it("offers only valid curated emoji", () => {
    for (const e of EMOJI) expect(sanitizeIcon(e), e).toBe(e);
  });
});

describe("developer icon set", () => {
  it("covers frontend, api, database, cdn and art, each in a category", () => {
    for (const id of ["layout", "api", "database", "cdn", "paintbrush"]) expect(ICON_IDS).toContain(id);
    for (const id of ICON_IDS) expect(ICON_CATEGORIES, id).toContain(ICONS[id].cat);
    for (const c of ICON_CATEGORIES) expect(ICON_IDS.some((id) => ICONS[id].cat === c), c).toBe(true);
  });
  it("searches by name, id, category and keyword", () => {
    expect(searchIcons("").flatMap((g) => g.ids)).toHaveLength(ICON_IDS.length);
    expect(searchIcons("docker").flatMap((g) => g.ids)).toContain("container");
    expect(searchIcons("art").map((g) => g.cat)).toContain("Art & Design");
    expect(searchIcons("zzzz")).toEqual([]);
  });
  it("picker shows category headings and filters", () => {
    const m = mount(<IconPicker title="t" onPick={() => {}} onClose={() => {}} />);
    expect(m.host.querySelectorAll("section[data-cat]").length).toBe(ICON_CATEGORIES.length);
    const input = m.host.querySelector<HTMLInputElement>(".icon-search")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "cdn");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(m.host.querySelector('[aria-label="CDN"]')).not.toBeNull();
    expect(m.host.querySelector('[aria-label="Server"]')).toBeNull();
    m.unmount();
  });
});

describe("icon state", () => {
  it("sets, clears and persists workspace and tab icons", () => {
    let s = initialState();
    const ws = s.workspaces[0].id, tab = s.workspaces[0].tabs[0].id;
    s = reducer(s, { type: "workspace/icon", id: ws, icon: "server" });
    s = reducer(s, { type: "tab/icon", id: tab, icon: "🔥" });
    s = reducer(s, { type: "tab/color", id: tab, color: "blue" });
    const back = sanitize(JSON.parse(JSON.stringify(s)))!;
    expect(back.workspaces[0].icon).toBe("server");
    expect(back.workspaces[0].tabs[0].icon).toBe("🔥");
    expect(back.workspaces[0].tabs[0].color).toBe("blue");
    s = reducer(s, { type: "workspace/icon", id: ws });
    s = reducer(s, { type: "tab/icon", id: tab, icon: "not an icon" });
    expect(s.workspaces[0].icon).toBeUndefined();
    expect(s.workspaces[0].tabs[0].icon).toBeUndefined();
  });
  it("loads old saves without icons and drops junk", () => {
    const s = initialState();
    const raw = JSON.parse(JSON.stringify(s));
    expect(sanitize(raw)!.workspaces[0].icon).toBeUndefined();
    raw.workspaces[0].icon = "<script>";
    raw.workspaces[0].tabs[0].icon = 42;
    const out = sanitize(raw)!;
    expect(out.workspaces[0].icon).toBeUndefined();
    expect(out.workspaces[0].tabs[0].icon).toBeUndefined();
  });
  it("duplicating a workspace keeps its icon", () => {
    let s = initialState();
    s = reducer(s, { type: "workspace/icon", id: s.activeWorkspaceId, icon: "bug" });
    s = reducer(s, { type: "workspace/duplicate", id: s.activeWorkspaceId });
    expect(s.workspaces[1].icon).toBe("bug");
  });
});

describe("rendering", () => {
  it("renders built-in icons as svg and emoji as text; nothing for junk", () => {
    const m = mount(<><Icon id="flame" /><Icon id="🚀" /><Icon id="zzz" /><Icon /></>);
    expect(m.host.querySelectorAll("svg")).toHaveLength(1);
    expect(m.host.querySelector(".kicon-emoji")?.textContent).toBe("🚀");
    expect(m.host.querySelectorAll(".kicon")).toHaveLength(2);
    m.unmount();
  });
  it("uncoloured icons stay readable on every theme", () => {
    for (const t of themes) for (const bg of [t.ui.bg, t.ui.bg2, t.ui.bg3]) {
      expect(contrast(t.ui.fg, bg), `${t.id} fg on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("IconPicker", () => {
  it("picks a built-in icon, a custom emoji and clears", () => {
    const onPick = vi.fn(), onClose = vi.fn();
    const m = mount(<IconPicker title="Tab icon" current="rocket" onPick={onPick} onClose={onClose} />);
    expect(m.host.querySelectorAll(".icon-cell").length).toBe(ICON_IDS.length + EMOJI.length);
    act(() => (m.host.querySelector('[aria-label="Server"]') as HTMLButtonElement).click());
    expect(onPick).toHaveBeenLastCalledWith("server");
    act(() => (m.host.querySelector(".icon-actions button") as HTMLButtonElement).click());
    expect(onPick).toHaveBeenLastCalledWith(undefined);
    expect(onClose).toHaveBeenCalledTimes(2);
    const input = m.host.querySelector(".icon-custom input") as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { set.call(input, "🦄"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => { (m.host.querySelector(".icon-custom button") as HTMLButtonElement).click(); });
    expect(onPick).toHaveBeenLastCalledWith("🦄");
    m.unmount();
  });
  it("closes on Escape", () => {
    const onClose = vi.fn();
    const m = mount(<IconPicker title="x" onPick={() => {}} onClose={onClose} />);
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(onClose).toHaveBeenCalled();
    m.unmount();
  });
});

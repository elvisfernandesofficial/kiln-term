import { describe, expect, it } from "vitest";
import { ACTIONS, defaultSettings, displayCombo, normalizeCombo, actionForEvent, comboFromEvent } from "./settings";
import { checkCombo, conflictsFor, exportBindings, parseBindings, withBinding } from "./shortcuts";
import { CATEGORIES, categoryOf, isCategorised, ALL_STATIC_IDS } from "./categories";

const ev = (init: Partial<KeyboardEvent> & { key: string }) =>
  ({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, code: "", ...init }) as KeyboardEvent;

describe("checkCombo", () => {
  it("blocks terminal-critical keys on Windows/Linux and macOS", () => {
    for (const c of ["Mod+C", "Mod+D", "Mod+Z", "Mod+Shift+C", "Mod+Shift+V", "Escape", "A", "Enter", "Shift+A", "ArrowUp"])
      expect(checkCombo(c, false).level, c).toBe("blocked");
    expect(checkCombo("Ctrl+C", true).level).toBe("blocked");
    expect(checkCombo("Mod+C", true).level).toBe("warn"); // Cmd+C is the macOS copy key, not a terminal key
    expect(checkCombo("Mod+Q", true).level).toBe("blocked");
  });
  it("warns on readline keys but allows Cmd on macOS", () => {
    expect(checkCombo("Mod+R", false).level).toBe("warn");
    expect(checkCombo("Mod+R", true).level).toBe("ok");
    expect(checkCombo("Ctrl+R", true).level).toBe("warn");
  });
  it("blocks the Windows key and Alt+F4", () => {
    expect(checkCombo("Meta+X", false).level).toBe("blocked");
    expect(checkCombo("Alt+F4", false).level).toBe("blocked");
  });
  it("allows normal app shortcuts", () => {
    for (const c of ["Mod+Shift+P", "F5", "Mod+Alt+ArrowLeft", "Mod+,", "Alt+Shift+T"]) expect(checkCombo(c, false).level, c).toBe("ok");
  });
  it("never blocks a shipped default", () => {
    for (const mac of [false, true])
      for (const a of ACTIONS) if (a.defaultKey) expect(checkCombo(a.defaultKey, mac).level, `${a.id} mac=${mac}`).not.toBe("blocked");
  });
});

describe("conflicts and bindings", () => {
  it("finds other actions on the same key, treating Ctrl as Mod off macOS", () => {
    const s = defaultSettings();
    expect(conflictsFor(s, "tab.new", "Mod+Shift+W", false)).toEqual(["tab.close"]);
    expect(conflictsFor(s, "tab.next", "Mod+Tab", false)).toEqual([]);
    expect(conflictsFor(s, "tab.close", "Mod+Shift+W", false)).toEqual([]);
  });
  it("drops the override when set back to the default", () => {
    expect(withBinding({}, "tab.new", "Mod+Shift+T", false)).toEqual({});
    expect(withBinding({}, "tab.new", "Mod+Shift+Y", false)).toEqual({ "tab.new": "Mod+Shift+Y" });
    expect(withBinding({}, "tab.new", "", false)).toEqual({ "tab.new": "" });
  });
  it("Ctrl+Tab default works on Windows", () => {
    const s = defaultSettings();
    expect(actionForEvent(s, ev({ key: "Tab", ctrlKey: true, code: "Tab" }), false)).toBe("tab.next");
    expect(actionForEvent(s, ev({ key: "Tab", ctrlKey: true, shiftKey: true, code: "Tab" }), false)).toBe("tab.prev");
    expect(actionForEvent(s, ev({ key: "Tab", ctrlKey: true, code: "Tab" }), true)).toBe("tab.next");
  });
  it("records the Windows key as Meta, not Ctrl", () => {
    expect(comboFromEvent(ev({ key: "x", metaKey: true, code: "KeyX" }), false)).toBe("Meta+X");
    expect(comboFromEvent(ev({ key: "x", ctrlKey: true, code: "KeyX" }), true)).toBe("Ctrl+X");
  });
});

describe("displayCombo", () => {
  it("shows Windows/Linux style", () => {
    expect(displayCombo("Mod+Shift+T", false)).toBe("Ctrl+Shift+T");
    expect(displayCombo("Mod+Alt+ArrowLeft", false)).toBe("Ctrl+Alt+←");
    expect(displayCombo("Ctrl+Tab", false)).toBe("Ctrl+Tab");
    expect(displayCombo("Meta+X", false)).toBe("Win+X");
    expect(displayCombo("", false)).toBe("unbound");
  });
  it("shows macOS symbols in Apple's order", () => {
    expect(displayCombo("Mod+Shift+T", true)).toBe("⇧⌘T");
    expect(displayCombo("Ctrl+Tab", true)).toBe("⌃Tab");
    expect(displayCombo("Mod+Alt+ArrowLeft", true)).toBe("⌥⌘←");
    expect(displayCombo("Mod+Shift+PageUp", true)).toBe("⇧⌘PgUp");
  });
  it("normalises", () => {
    expect(normalizeCombo("Shift+Ctrl+t", false)).toBe("Mod+Shift+T");
    expect(normalizeCombo("Shift+Ctrl+t", true)).toBe("Ctrl+Shift+T");
  });
});

describe("import / export", () => {
  it("round-trips", () => {
    const s = defaultSettings();
    s.keybindings = { "tab.new": "Mod+Shift+Y", "tab.close": "" };
    const r = parseBindings(exportBindings(s), false);
    expect(r).toEqual({ ok: true, keybindings: { "tab.new": "Mod+Shift+Y", "tab.close": "" }, skipped: [] });
  });
  it("skips unknown actions, junk and blocked keys, and rejects other files", () => {
    const text = JSON.stringify({ kind: "kiln-keybindings", version: 1, keybindings: { "tab.new": "Mod+C", bogus: "Mod+K", "tab.close": 5, "pane.close": "Mod+Shift+Q", "help.open": "not a key!" } });
    const r = parseBindings(text, false);
    expect(r.ok && r.keybindings).toEqual({ "pane.close": "Mod+Shift+Q" });
    expect(r.ok && r.skipped.length).toBe(4);
    expect(parseBindings("nope", false).ok).toBe(false);
    expect(parseBindings(JSON.stringify({ keybindings: {} }), false).ok).toBe(false);
  });
});

describe("categories", () => {
  it("puts every action and extra command in a real group", () => {
    for (const id of ALL_STATIC_IDS()) expect(isCategorised(id), id).toBe(true);
    for (const id of ALL_STATIC_IDS()) expect(CATEGORIES).toContain(categoryOf(id));
    expect(categoryOf("theme:dracula")).toBe("Themes & colours");
    expect(categoryOf("ssh:abc")).toBe("SSH");
  });
});

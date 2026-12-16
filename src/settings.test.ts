import { describe, expect, it } from "vitest";
import { actionForEvent, bindingFor, comboFromEvent, defaultSettings, normalizeCombo, sanitizeSettings } from "./settings";

const ev = (init: Partial<KeyboardEvent> & { key: string }) =>
  ({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, code: "", ...init }) as KeyboardEvent;

describe("keybindings", () => {
  it("maps events to canonical combos", () => {
    expect(comboFromEvent(ev({ key: "t", ctrlKey: true, shiftKey: true, code: "KeyT" }), false)).toBe("Mod+Shift+T");
    expect(comboFromEvent(ev({ key: "k", metaKey: true, code: "KeyK" }), true)).toBe("Mod+K");
    expect(comboFromEvent(ev({ key: "Shift", shiftKey: true }), false)).toBeNull();
    expect(comboFromEvent(ev({ key: "}", ctrlKey: true, shiftKey: true, code: "BracketRight" }), false)).toBe("Mod+Shift+]");
  });

  it("resolves default and overridden bindings", () => {
    const s = defaultSettings();
    const e = ev({ key: "K", ctrlKey: true, code: "KeyK" });
    expect(actionForEvent(s, e, false)).toBe("palette.open");
    s.keybindings["palette.open"] = "Mod+P";
    expect(actionForEvent(s, e, false)).toBeNull();
    expect(actionForEvent(s, ev({ key: "p", ctrlKey: true, code: "KeyP" }), false)).toBe("palette.open");
    s.keybindings["palette.open"] = "";
    expect(bindingFor(s, "palette.open")).toBe("");
  });

  it("normalizes combos", () => {
    expect(normalizeCombo("Shift+Mod+t")).toBe("Mod+Shift+T");
  });
});

describe("sanitizeSettings", () => {
  it("falls back to defaults for junk", () => {
    expect(sanitizeSettings(null)).toEqual(defaultSettings());
    const s = sanitizeSettings({ themeId: "nope", fontSize: 500, keybindings: { "tab.new": "Mod+T", bogus: "x" } });
    expect(s.themeId).toBe("kiln-dark");
    expect(s.fontSize).toBe(32);
    expect(s.keybindings).toEqual({ "tab.new": "Mod+T" });
  });

  it("keeps automatic updates on by default and respects an explicit choice", () => {
    expect(defaultSettings().autoUpdate).toBe(true);
    expect(sanitizeSettings({}).autoUpdate).toBe(true);
    expect(sanitizeSettings({ autoUpdate: false }).autoUpdate).toBe(false);
    expect(sanitizeSettings({ autoUpdate: "no" }).autoUpdate).toBe(true);
  });
});

describe("sidebarCollapsed", () => {
  it("defaults to expanded and keeps a saved boolean", () => {
    expect(sanitizeSettings({}).sidebarCollapsed).toBe(false);
    expect(sanitizeSettings({ sidebarCollapsed: true }).sidebarCollapsed).toBe(true);
    expect(sanitizeSettings({ sidebarCollapsed: "yes" }).sidebarCollapsed).toBe(false);
  });
});

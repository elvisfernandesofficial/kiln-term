import { describe, expect, it } from "vitest";
import { ART, ART_IDS, ART_NONE, artCssUrl, clampArtOpacity, effectiveArt, sanitizeArt, sanitizePaneArt } from "./art";
import { initialState, reducer, sanitize } from "./state";
import { leaves } from "./panes";
import { defaultSettings, sanitizeSettings } from "./settings";
import { buildWorkspaces, exportWorkspaces, parsePortable } from "./portable";

describe("art library", () => {
  it("has 30 uniquely named pieces that all draw valid-looking SVG", () => {
    expect(ART).toHaveLength(30);
    expect(ART_IDS.size).toBe(30);
    expect(new Set(ART.map((a) => a.name)).size).toBe(30);
    for (const a of ART) {
      const body = a.draw("#ff8a3d");
      expect(body.length, a.id).toBeGreaterThan(50);
      expect(body, a.id).not.toMatch(/NaN|undefined/);
    }
  });
  it("is deterministic and uses the given colour", () => {
    expect(artCssUrl("s-sunset", "#123456")).toBe(artCssUrl("s-sunset", "#123456"));
    expect(decodeURIComponent(artCssUrl("p-waves", "#123456")!)).toContain("#123456");
    expect(artCssUrl("nope", "#fff")).toBeUndefined();
  });
  it("sanitises ids and opacity", () => {
    expect(sanitizeArt("s-sunset")).toBe("s-sunset");
    expect(sanitizeArt("none")).toBeUndefined();
    expect(sanitizeArt("x")).toBeUndefined();
    expect(sanitizePaneArt("none")).toBe("none");
    expect(clampArtOpacity(5)).toBe(0.6);
    expect(clampArtOpacity(0)).toBe(0.05);
  });
  it("lets a pane override or hide the workspace background", () => {
    expect(effectiveArt(undefined, "p-rings")).toBe("p-rings");
    expect(effectiveArt("s-sunset", "p-rings")).toBe("s-sunset");
    expect(effectiveArt(ART_NONE, "p-rings")).toBeUndefined();
  });
});

describe("art in state", () => {
  it("sets, copies, persists and cleans workspace and pane art", () => {
    let s = initialState();
    const wid = s.activeWorkspaceId;
    s = reducer(s, { type: "workspace/art", id: wid, art: "s-sunset" });
    expect(s.workspaces[0].art).toBe("s-sunset");
    s = reducer(s, { type: "workspace/art", id: wid, art: "bogus" });
    expect(s.workspaces[0].art).toBeUndefined();
    s = reducer(s, { type: "workspace/art", id: wid, art: "p-waves" });
    const pane = leaves(s.workspaces[0].tabs[0].root)[0].id;
    s = reducer(s, { type: "pane/art", id: pane, art: "none" });
    expect(leaves(s.workspaces[0].tabs[0].root)[0].art).toBe("none");
    s = reducer(s, { type: "workspace/duplicate", id: wid });
    expect(s.workspaces[1].art).toBe("p-waves");
    const back = sanitize(JSON.parse(JSON.stringify(s)));
    expect(back?.workspaces[0].art).toBe("p-waves");
    expect(leaves(back!.workspaces[0].tabs[0].root)[0].art).toBe("none");
    const bad = JSON.parse(JSON.stringify(s));
    bad.workspaces[0].art = "evil";
    bad.workspaces[0].tabs[0].root.art = "evil";
    expect(sanitize(bad)?.workspaces[0].art).toBeUndefined();
  });
  it("settings clamp strength", () => {
    expect(defaultSettings().artOpacity).toBe(0.25);
    expect(sanitizeSettings({ artOpacity: 9 }).artOpacity).toBe(0.6);
    expect(sanitizeSettings({ artOpacity: "x" }).artOpacity).toBe(0.25);
  });
  it("survives export and import", () => {
    let s = initialState();
    s = reducer(s, { type: "workspace/art", id: s.activeWorkspaceId, art: "s-lighthouse" });
    const pane = leaves(s.workspaces[0].tabs[0].root)[0].id;
    s = reducer(s, { type: "pane/art", id: pane, art: "p-rings" });
    const text = JSON.stringify(exportWorkspaces(s.workspaces));
    const parsed = parsePortable(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const [ws] = buildWorkspaces(parsed.file, { allowStartup: false });
    expect(ws.art).toBe("s-lighthouse");
    expect(leaves(ws.tabs[0].root)[0].art).toBe("p-rings");
  });
});

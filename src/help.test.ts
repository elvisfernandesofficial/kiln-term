import { describe, expect, it } from "vitest";
import { ACTIONS, defaultSettings, bindingFor } from "./settings";
import { commandTitle, EXTRA_COMMANDS, HELP_TOPICS, isExtraCommand, searchHelp } from "./help";
import { themes } from "./themes";

const known = (id: string) => ACTIONS.some((a) => a.id === id) || isExtraCommand(id);

describe("help content stays in sync with the app", () => {
  it("every topic id is unique and has text", () => {
    const ids = HELP_TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of HELP_TOPICS) {
      expect(t.title.trim()).not.toBe("");
      expect(t.body.trim()).not.toBe("");
    }
  });

  it("every documented shortcut and button runs a command that still exists", () => {
    for (const t of HELP_TOPICS) {
      for (const id of t.shortcuts ?? []) expect(ACTIONS.some((a) => a.id === id), `${t.id}: shortcut ${id}`).toBe(true);
      for (const a of t.actions ?? []) expect(known(a.command), `${t.id}: button ${a.command}`).toBe(true);
    }
  });

  it("every keyboard action is explained in some topic", () => {
    const covered = new Set(HELP_TOPICS.flatMap((t) => [...(t.shortcuts ?? []), ...(t.actions ?? []).map((a) => a.command)]));
    const missing = ACTIONS.filter((a) => !covered.has(a.id)).map((a) => a.id);
    expect(missing, "add these actions to a topic in src/help.ts").toEqual([]);
  });

  it("shortcuts shown come from the real bindings, not typed text", () => {
    const s = defaultSettings();
    for (const t of HELP_TOPICS) for (const id of t.shortcuts ?? []) expect(bindingFor(s, id)).not.toBe("");
    // Body text must not hard-code key combinations that could go stale.
    for (const t of HELP_TOPICS) expect(t.body, t.id).not.toMatch(/\b(Ctrl|Cmd|Alt)\+/);
  });

  it("extra commands have titles", () => {
    for (const [id, title] of Object.entries(EXTRA_COMMANDS)) {
      expect(title.length, id).toBeGreaterThan(3);
      expect(commandTitle(id)).toBe(title);
    }
  });

  it("mentions of the themes feature are backed by themes", () => {
    expect(themes.length).toBeGreaterThan(1);
  });
});

describe("searchHelp", () => {
  const top = (q: string) => searchHelp(q)[0]?.id;
  it("finds the right topic from a plain question", () => {
    expect(top("how do I split a pane?")).toBe("panes");
    expect(top("splitting my terminal in two")).toBe("panes");
    expect(top("change the theme")).toBe("themes");
    expect(top("how can I save a command I use a lot")).toBe("snippets");
    expect(top("connect to my server over ssh")).toBe("ssh");
    expect(top("back up my workspace")).toBe("export");
    expect(top("make the text bigger")).toBe("font");
    expect(top("rebind a keyboard shortcut")).toBe("keys");
    expect(top("search old commands")).toBe("history");
  });
  it("returns every topic for an empty question and none for nonsense", () => {
    expect(searchHelp("").length).toBe(HELP_TOPICS.length);
    expect(searchHelp("zzzqqq")).toEqual([]);
  });
});

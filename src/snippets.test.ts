import { describe, expect, it } from "vitest";
import { cleanSnippet, exportSnippets, mergeSnippets, parseSnippets, sanitizeSnippets, snippetRunInput, stringifySnippets } from "./snippets";
import { reducer, sanitize, initialState } from "./state";

describe("cleanSnippet", () => {
  it("trims the name and cleans the command", () => {
    expect(cleanSnippet("  Dev \n", "npm run dev\r\n")).toEqual({ name: "Dev", command: "npm run dev" });
  });
  it("strips escape sequences from the command", () => {
    expect(cleanSnippet("x", "echo \x1b[31mhi")!.command).toBe("echo [31mhi");
  });
  it("rejects an empty name or command", () => {
    expect(cleanSnippet("", "ls")).toBeUndefined();
    expect(cleanSnippet("a", "  ")).toBeUndefined();
    expect(cleanSnippet(1, "ls")).toBeUndefined();
  });
});

describe("sanitizeSnippets", () => {
  it("keeps good entries, drops bad ones and fixes duplicate ids", () => {
    const out = sanitizeSnippets([{ id: "a", name: "A", command: "ls" }, { id: "a", name: "B", command: "pwd" }, { name: "", command: "x" }, null]);
    expect(out.map((s) => s.name)).toEqual(["A", "B"]);
    expect(new Set(out.map((s) => s.id)).size).toBe(2);
  });
  it("returns an empty list for junk", () => {
    expect(sanitizeSnippets(undefined)).toEqual([]);
    expect(sanitizeSnippets("x")).toEqual([]);
  });
});

describe("export and import", () => {
  const list = [{ id: "1", name: "Dev", command: "npm run dev" }, { id: "2", name: "Two", command: "a\nb" }];
  it("round-trips without ids", () => {
    const text = stringifySnippets(exportSnippets(list, new Date(0)));
    expect(text).not.toContain('"id"');
    const parsed = parseSnippets(text);
    expect(parsed).toEqual({ ok: true, skipped: 0, snippets: [{ name: "Dev", command: "npm run dev" }, { name: "Two", command: "a\nb" }] });
  });
  it("rejects wrong files with a readable error", () => {
    expect(parseSnippets("nope")).toMatchObject({ ok: false });
    expect(parseSnippets('{"format":"kiln-workspaces","version":1}')).toMatchObject({ ok: false, error: "This is not a Kiln snippet file." });
    expect(parseSnippets('{"format":"kiln-snippets","version":9,"snippets":[]}')).toMatchObject({ ok: false });
    expect(parseSnippets('{"format":"kiln-snippets","version":1,"snippets":[{"name":"","command":""}]}')).toMatchObject({ ok: false });
  });
  it("skips bad entries and counts them", () => {
    const r = parseSnippets('{"format":"kiln-snippets","version":1,"snippets":[{"name":"a","command":"ls"},{"name":"b"}]}');
    expect(r).toMatchObject({ ok: true, skipped: 1 });
  });
  it("merge skips exact duplicates and keeps same-name different commands", () => {
    let n = 0;
    const r = mergeSnippets(list, [{ name: "Dev", command: "npm run dev" }, { name: "Dev", command: "yarn dev" }], () => `n${n++}`);
    expect(r.added).toBe(1);
    expect(r.snippets.map((s) => s.id)).toEqual(["1", "2", "n0"]);
  });
});

describe("running", () => {
  it("sends each line followed by Enter", () => {
    expect(snippetRunInput({ command: "cd x\nls" })).toBe("cd x\rls\r");
  });
});

describe("state integration", () => {
  it("saves and restores snippets, and older saves load without them", () => {
    const s = reducer(initialState(), { type: "snippets/set", snippets: [{ id: "1", name: "A", command: "ls" }] });
    expect(sanitize(JSON.parse(JSON.stringify(s)))!.snippets).toEqual([{ id: "1", name: "A", command: "ls" }]);
    const old = JSON.parse(JSON.stringify(initialState()));
    delete old.snippets;
    expect(sanitize(old)!.snippets).toEqual([]);
  });
});

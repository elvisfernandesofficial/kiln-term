import { describe, expect, it } from "vitest";
import {
  API_LIMITS, QUICK_PREFIX, diffLines, fill, jsonLines, jsonValueText, newApiPane, newEndpoint, newEnv, newVar, newIdentity, authParts, maskSecrets, redact, exportApi, remapApi, parseCurl, parseLine,
  prepare, pruneCards, runChecks, sanitizeApi, setVar, shellSplit, toCurl, varNameFor, varsIn, previousCard, type Card, type Env,
} from "./api";

const env = (vars: Record<string, string>): Env => ({ id: "e", name: "test", vars: Object.entries(vars).map(([k, v]) => newVar(k, v)) });

const last = <T,>(a: T[]): T => a[a.length - 1];

describe("variables", () => {
  it("finds and fills {{names}}, leaving unknown ones alone", () => {
    expect(varsIn("{{a}}/x/{{ b }}/{{a}}")).toEqual(["a", "b"]);
    expect(fill("{{baseUrl}}/u/{{id}}", new Map([["baseUrl", "http://h"]]))).toBe("http://h/u/{{id}}");
  });
  it("setVar adds or replaces", () => {
    const e = setVar(setVar(env({ a: "1" }), "a", "2"), "b", "3");
    expect(e.vars.map((v) => [v.k, v.v])).toEqual([["a", "2"], ["b", "3"]]);
  });
  it("names a variable from the JSON key", () => {
    expect(varNameFor("user id")).toBe("user_id");
    expect(varNameFor("9lives")).toBe("lives");
    expect(varNameFor(undefined)).toBe("value");
  });
});

describe("prepare", () => {
  it("fills the address, adds enabled params, and reports missing variables", () => {
    const ep = newEndpoint({ url: "{{baseUrl}}/users/{{id}}", params: [{ k: "q", v: "a b", on: true }, { k: "skip", v: "1", on: false }, { k: "", v: "x", on: true }] });
    const p = prepare(ep, env({ baseUrl: "http://h" }));
    expect(p.url).toBe("http://h/users/{{id}}?q=a%20b");
    expect(p.missing).toEqual(["id"]);
  });
  it("appends params to an address that already has a query", () => {
    const p = prepare(newEndpoint({ url: "http://h/x?a=1", params: [{ k: "b", v: "2", on: true }] }), undefined);
    expect(p.url).toBe("http://h/x?a=1&b=2");
  });
  it("sends a JSON body with a Content-Type, but never with GET", () => {
    const post = prepare(newEndpoint({ method: "POST", url: "http://h", body: '{"a":"{{x}}"}' }), env({ x: "1" }));
    expect(post.body).toBe('{"a":"1"}');
    expect(post.headers).toEqual([["Content-Type", "application/json"]]);
    expect(prepare(newEndpoint({ method: "GET", url: "http://h", body: "{}" }), undefined).body).toBeUndefined();
  });
  it("keeps a Content-Type the user set", () => {
    const p = prepare(newEndpoint({ method: "POST", url: "http://h", body: "{}", headers: [{ k: "content-type", v: "text/plain", on: true }] }), undefined);
    expect(p.headers).toEqual([["content-type", "text/plain"]]);
  });
});

describe("the one-line bar", () => {
  it("reads a method and a path", () => {
    expect(parseLine("GET /users")).toMatchObject({ method: "GET", url: "{{baseUrl}}/users", body: "" });
    expect(parseLine("/users")).toMatchObject({ method: "GET", url: "{{baseUrl}}/users" });
    expect(parseLine("post /users {\"a\": 1}")).toMatchObject({ method: "POST", url: "{{baseUrl}}/users", body: '{"a": 1}' });
    expect(parseLine("users")).toMatchObject({ url: "{{baseUrl}}/users" });
  });
  it("accepts a full address, with or without a scheme", () => {
    expect(parseLine("DELETE https://x.test/a/1")).toMatchObject({ method: "DELETE", url: "https://x.test/a/1" });
    expect(parseLine("localhost:3000/health")).toMatchObject({ method: "GET", url: "http://localhost:3000/health" });
    expect(parseLine("{{baseUrl}}/z")).toMatchObject({ url: "{{baseUrl}}/z" });
  });
  it("returns null for nothing", () => {
    expect(parseLine("   ")).toBeNull();
  });
});

describe("curl", () => {
  it("splits like a shell", () => {
    expect(shellSplit(`curl -X POST 'http://h/a b' -H "X: \\"q\\"" \\\n -d '{"a":1}'`)).toEqual(["curl", "-X", "POST", "http://h/a b", "-H", 'X: "q"', "-d", '{"a":1}']);
  });
  it("parses method, headers, body and address", () => {
    const p = parseCurl(`curl -sS -X PUT https://h/x -H 'Authorization: Bearer abc' -H "Accept: application/json" --data-raw '{"a":1}'`)!;
    expect(p.method).toBe("PUT");
    expect(p.url).toBe("https://h/x");
    expect(p.headers).toEqual([{ k: "Authorization", v: "Bearer abc", on: true }, { k: "Accept", v: "application/json", on: true }]);
    expect(p.body).toBe('{"a":1}');
  });
  it("defaults to POST when there is a body, and understands --url", () => {
    expect(parseCurl("curl --url=https://h/x -d a=1")).toMatchObject({ method: "POST", url: "https://h/x", body: "a=1" });
    expect(parseCurl("curl https://h")).toMatchObject({ method: "GET" });
    expect(parseCurl("curl")).toBeNull();
    expect(parseLine("curl https://h/a")).toMatchObject({ url: "https://h/a" });
  });
  it("round-trips through toCurl", () => {
    const text = toCurl({ method: "POST", url: "http://h/it's", headers: [["X-A", "b c"]], body: `{"q":"it's"}` });
    const p = parseCurl(text)!;
    expect(p).toMatchObject({ method: "POST", url: "http://h/it's", body: `{"q":"it's"}` });
    expect(p.headers).toEqual([{ k: "X-A", v: "b c", on: true }]);
  });
});

describe("results", () => {
  it("runs checks", () => {
    const r = runChecks([{ t: "status", v: "201" }, { t: "has", v: "total" }, { t: "ms", v: "100" }, { t: "ms", v: "abc" }], { status: 201, ms: 50, body: '{"total":1}' });
    expect(r.map((c) => c.ok)).toEqual([true, true, true, false]);
  });
  it("splits JSON into clickable values", () => {
    const l = jsonLines(JSON.stringify({ id: 1, name: "A \"q\"", ok: true, n: null, list: [1], o: {} }, null, 2));
    const byKey = Object.fromEntries(l.filter((x) => x.key).map((x) => [x.key, x]));
    expect(byKey.id).toMatchObject({ kind: "number", value: "1", tail: "," });
    expect(jsonValueText(byKey.name.value!)).toBe('A "q"');
    expect(byKey.ok.kind).toBe("bool");
    expect(byKey.n.kind).toBe("null");
    expect(byKey.list.value).toBeUndefined(); // an opening bracket is not a value
    expect(l.find((x) => x.value === "1" && !x.key)?.indent).toBe("    ");
  });
  it("diffs lines", () => {
    const d = diffLines("a\nb\nc", "a\nx\nc\nd");
    expect(d.map((x) => x.kind + ":" + x.text)).toEqual(["same:a", "del:b", "add:x", "same:c", "add:d"]);
  });
});

const card = (id: string, ep = newEndpoint({ id: "p1" }), over: Partial<Card> = {}): Card => ({ id, at: 0, ep, url: "http://h/" + ep.id, sent: "", env: "t", ms: 1, size: 1, headers: [], body: "{}", checks: [], ...over });

describe("keeping results", () => {
  it("keeps the newest 20 per request and every pinned one", () => {
    const cards = Array.from({ length: 30 }, (_, i) => card(`c${i}`, newEndpoint({ id: "p1" }), i === 0 ? { pinned: true } : {}));
    const kept = pruneCards(cards);
    expect(kept).toHaveLength(API_LIMITS.perRequest + 1);
    expect(kept[0].id).toBe("c0");
    expect(last(kept).id).toBe("c29");
  });
  it("counts each request separately, and quick ones by method and address", () => {
    const q = (id: string, path: string) => card(id, newEndpoint({ id: QUICK_PREFIX + id }), { url: "http://h" + path });
    const cards = [card("a", newEndpoint({ id: "p1" })), card("b", newEndpoint({ id: "p2" })), q("x", "/1"), q("y", "/1"), q("z", "/2")];
    expect(previousCard(cards, cards[3])?.id).toBe("x");
    expect(previousCard(cards, cards[4])).toBeUndefined();
    expect(previousCard(cards, cards[1])).toBeUndefined();
  });
});

describe("reading saved data", () => {
  it("makes an empty pane from junk and older saves", () => {
    expect(sanitizeApi(undefined)).toBeUndefined();
    expect(sanitizeApi("x")).toBeUndefined();
    const a = sanitizeApi({})!;
    expect(a.endpoints).toEqual([]);
    expect(a.envs).toHaveLength(1);
    expect(a.env).toBe(a.envs[0].id);
  });
  it("repairs fields, drops bad rows and duplicate ids, and limits sizes", () => {
    const a = sanitizeApi({
      endpoints: [
        { id: "a", name: "\u0000A", method: "nope", url: "x".repeat(10_000), params: [{ k: "q", v: 1 }, 5], checks: [{ t: "status", v: "200" }, { t: "evil", v: "1" }] },
        { id: "a", name: "dup" },
        { name: "no id" },
        null,
      ],
      envs: [{ id: "e1", name: "staging", vars: [{ k: "baseUrl", v: "http://h" }, { k: 3 }] }],
      env: "missing",
      selected: "a",
      cards: [{ id: "c", ep: { id: "a" }, status: 999, body: "ok" }, { id: "bad" }],
    })!;
    expect(a.endpoints).toHaveLength(1);
    expect(a.endpoints[0]).toMatchObject({ id: "a", method: "GET", params: [{ k: "q", v: "", on: true }] });
    expect(a.endpoints[0].url).toHaveLength(API_LIMITS.url);
    expect(a.endpoints[0].checks).toEqual([{ t: "status", v: "200" }]);
    expect(a.envs[0].vars.map((v) => [v.k, v.v])).toEqual([["baseUrl", "http://h"]]);
    expect(a.env).toBe("e1");
    expect(a.selected).toBe("a");
    expect(a.cards).toHaveLength(1);
    expect(a.cards[0].status).toBeUndefined();
  });
  it("round-trips its own output", () => {
    const pane = newApiPane();
    pane.endpoints.push(newEndpoint({ name: "List", notes: "line1\nline2", params: [{ k: "a", v: "b", on: false }] }));
    pane.envs.push(newEnv("staging", "https://s"));
    pane.cards.push(card("c1", pane.endpoints[0], { pinned: true, checks: [{ ok: true, label: "x" }] }));
    expect(sanitizeApi(JSON.parse(JSON.stringify(pane)))).toEqual(pane);
  });
  it("keeps blank names while someone is typing", () => {
    const a = sanitizeApi({ envs: [{ id: "e", name: "", vars: [{ k: "", v: "" }] }] })!;
    expect(a.envs[0]).toMatchObject({ id: "e", name: "", vars: [{ k: "", v: "" }] });
  });
});

describe("auth and secrets", () => {
  const withIdentity = () => {
    const api = newApiPane();
    const id = { ...newIdentity("Bob"), kind: "bearer" as const };
    return { ...api, identities: [...api.identities, id], identity: id.id, id };
  };
  it("builds bearer and basic headers", () => {
    expect(authParts({ ...newIdentity("x"), kind: "bearer" }, "tok").headers).toEqual([["Authorization", "Bearer tok"]]);
    expect(authParts({ ...newIdentity("x"), kind: "basic", user: "a" }, "b").headers[0][1]).toBe("Basic " + btoa("a:b"));
  });
  it("masks and redacts secret values", () => {
    const e = { ...env({}), vars: [newVar("token", "", true), newVar("host", "h")] };
    expect(maskSecrets(e, "<secret>")!.vars[0].v).toBe("<secret>");
    expect(redact("x supersecret y", ["supersecret"])).not.toContain("supersecret");
  });
  it("export strips cards, secret values and credential headers", () => {
    const a = withIdentity();
    const ep = { ...newEndpoint(), headers: [{ k: "Authorization", v: "Bearer abc", on: true }] };
    const out = exportApi({ ...a, endpoints: [ep], cards: [{ id: "c" } as unknown as Card] });
    expect(out.cards ?? []).toEqual([]);
    expect(JSON.stringify(out)).not.toContain("Bearer abc");
  });
  it("remapApi gives fresh ids", () => {
    const a = withIdentity();
    const b = remapApi(a, true);
    expect(b.identities[1].id).not.toBe(a.identities[1].id);
  });
});

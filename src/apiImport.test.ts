import { describe, expect, it } from "vitest";
import { importText, mergeImport, parseDoc } from "./apiImport";
import { newApiPane } from "./api";

const oas = `
openapi: 3.0.3
info: { title: Pets }
servers:
  - url: https://api.example.com/v1
    description: production
paths:
  /pets/{id}:
    get:
      summary: Get a pet
      tags: [pets]
      parameters:
        - { name: id, in: path, required: true, schema: { type: integer } }
        - { name: verbose, in: query, schema: { type: boolean } }
  /pets:
    post:
      operationId: addPet
      security: []
      requestBody:
        content:
          application/json:
            schema: { $ref: "#/components/schemas/Pet" }
components:
  schemas:
    Pet:
      type: object
      properties:
        name: { type: string }
        owner: { $ref: "#/components/schemas/Pet" }
  securitySchemes:
    tok: { type: http, scheme: bearer }
    key: { type: apiKey, in: header, name: X-API-Key }
    oa: { type: oauth2, flows: {} }
`;

describe("openapi", () => {
  const r = importText(oas);
  if (!r.ok) throw new Error(r.error);
  it("reads endpoints, servers and security", () => {
    expect(r.data.kind).toBe("openapi");
    expect(r.data.endpoints.map((e) => e.name)).toEqual(["Get a pet", "addPet"]);
    expect(r.data.endpoints[0].url).toBe("{{baseUrl}}/pets/{{id}}");
    expect(r.data.endpoints[0].group).toBe("pets");
    expect(r.data.envs[0].vars[0].v).toBe("https://api.example.com/v1");
    expect(r.data.identities.map((i) => i.kind)).toEqual(["bearer", "apikey"]);
    expect(r.data.notes.join(" ")).toContain("oa");
  });
  it("builds a body from a schema, surviving a self-reference, and keeps no-auth", () => {
    const post = r.data.endpoints[1];
    expect(JSON.parse(post.body).name).toBe("string");
    expect(post.auth).toBe("none");
  });
  it("never follows a non-local $ref", () => {
    const x = importText(JSON.stringify({ openapi: "3.0.0", paths: { "/a": { $ref: "file:///etc/passwd" } } }));
    expect(x.ok).toBe(false);
  });
});

describe("postman", () => {
  it("reads a collection with folders", () => {
    const r = importText(JSON.stringify({
      info: { name: "C", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
      variable: [{ key: "baseUrl", value: "http://x" }],
      item: [{ name: "Users", item: [{ name: "List", request: { method: "GET", url: { raw: "{{baseUrl}}/users?a=1", query: [{ key: "a", value: "1" }] }, header: [{ key: "X", value: "y" }] } }] }],
    }));
    expect(r.ok && r.data.endpoints[0]).toMatchObject({ name: "List", group: "Users", method: "GET", url: "{{baseUrl}}/users" });
    expect(r.ok && r.data.envs[0].vars[0].k).toBe("baseUrl");
  });
  it("locks secret-looking variables in an environment file", () => {
    const r = importText(JSON.stringify({ name: "stg", values: [{ key: "host", value: "h" }, { key: "apiToken", value: "abc" }] }));
    expect(r.ok && r.data.envs[0].vars.map((v) => [v.k, v.v, !!v.secret])).toEqual([["host", "h", false], ["apiToken", "", true]]);
  });
});

describe("curl and merge", () => {
  it("reads several commands, with line continuations", () => {
    const r = importText("curl -X POST https://a.io/x \\\n -H 'A: b' -d '{\"k\":1}'\ncurl https://a.io/y");
    expect(r.ok && r.data.endpoints.length).toBe(2);
    expect(r.ok && r.data.endpoints[0].method).toBe("POST");
  });
  it("rejects nonsense and oversized text", () => {
    expect(importText("hello").ok).toBe(false);
    expect(importText("x".repeat(3_000_000)).ok).toBe(false);
    expect(parseDoc("")).toBeUndefined();
  });
  it("does not double up on a second import", () => {
    const r = importText(oas);
    if (!r.ok) throw new Error();
    const once = mergeImport(newApiPane(), r.data);
    const twice = mergeImport(once, r.data);
    expect(twice.endpoints.length).toBe(once.endpoints.length);
    expect(twice.envs.length).toBe(once.envs.length);
  });
});

describe("linked spec", () => {
  const read = (t: string) => { const r = importText(t); if (!r.ok) throw new Error(r.error); return r.data; };
  it("follows the file but keeps what the user added", async () => {
    const { syncSpec } = await import("./apiImport");
    const first = syncSpec(newApiPane(), read(oas));
    const get = first.endpoints.find((e) => e.name === "Get a pet")!;
    expect(get.from).toBe("spec");
    const mine = { ...get, mine: "my note", body: "{\"x\":1}" };
    const own = { ...first.endpoints[0], id: "own", from: undefined, name: "Mine" };
    const edited = { ...first, endpoints: [mine, own, ...first.endpoints.slice(1)] };
    // the file now renames the first endpoint and drops POST /pets
    const next = syncSpec(edited, read(oas.replace("Get a pet", "Fetch pet").replace(/  \/pets:[\s\S]*?components:/, "components:")));
    const kept = next.endpoints.find((e) => e.id === get.id)!;
    expect(kept.name).toBe("Fetch pet");
    expect(kept.mine).toBe("my note");
    expect(kept.body).toBe("{\"x\":1}");
    expect(next.endpoints.some((e) => e.name === "addPet")).toBe(false);
    expect(next.endpoints.some((e) => e.id === "own")).toBe(true);
  });
  it("is dropped from exports and not accepted from a copied-in file", async () => {
    const { exportApi, remapApi, sanitizeApi } = await import("./api");
    const { syncSpec } = await import("./apiImport");
    const linked = { ...syncSpec(newApiPane(), read(oas)), spec: { path: "/x/openapi.yaml", name: "openapi.yaml" } };
    const out = exportApi(linked);
    expect(out.spec).toBeUndefined();
    expect(out.endpoints.every((e) => e.from === undefined)).toBe(true);
    expect(remapApi(linked, false).spec).toBeUndefined();
    expect(remapApi(linked, true).spec?.path).toBe("/x/openapi.yaml");
    expect(sanitizeApi({ ...linked, spec: { path: 5 } })?.spec).toBeUndefined();
  });
});

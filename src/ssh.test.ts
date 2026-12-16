import { describe as suite, expect, it } from "vitest";
import { cleanTarget, describe, sanitizeProfiles, sshProblem, targetOf } from "./ssh";

suite("ssh profiles", () => {
  it("accepts normal targets", () => {
    for (const host of ["example.com", "10.0.0.5", "my_box-1", "fe80::1"]) expect(sshProblem({ host })).toBeNull();
    expect(sshProblem({ host: "h", user: "deploy.user", port: 22, jump: "me@bastion:22,other" })).toBeNull();
  });

  it("rejects anything ssh could read as an option or a shell expression", () => {
    for (const host of ["", " ", "-oProxyCommand=x", "a b", "a;b", "a$(x)"]) expect(sshProblem({ host })).not.toBeNull();
    expect(sshProblem({ host: "h", user: "-x" })).not.toBeNull();
    expect(sshProblem({ host: "h", jump: "-oProxyCommand=x" })).not.toBeNull();
    expect(sshProblem({ host: "h", port: 0 })).not.toBeNull();
    expect(sshProblem({ host: "h", port: 70000 })).not.toBeNull();
    expect(sshProblem({ host: "h", port: 2.5 })).not.toBeNull();
  });

  it("cleans targets and drops unknown fields, including anything that looks like a password", () => {
    const t = cleanTarget({ host: " box ", user: "", port: 2222, identity: " ~/.ssh/id ", password: "hunter2", extra: 1 });
    expect(t).toEqual({ host: "box", port: 2222, identity: "~/.ssh/id" });
    expect(cleanTarget({ host: "-bad" })).toBeNull();
    expect(cleanTarget(null)).toBeNull();
  });

  it("sanitizes a list: drops bad entries, duplicate ids and passwords", () => {
    const list = sanitizeProfiles([
      { id: "a", name: "Prod", host: "prod.example.com", user: "me", password: "x" },
      { id: "a", name: "dup", host: "other" },
      { id: "b", host: "-bad" },
      { name: "no id", host: "h" },
      { id: "c", host: "plain" },
    ]);
    expect(list.map((p) => p.id)).toEqual(["a", "c"]);
    expect(list[1].name).toBe("plain");
    expect(JSON.stringify(list)).not.toContain("hunter");
    expect("password" in list[0]).toBe(false);
    expect(sanitizeProfiles("nope")).toEqual([]);
  });

  it("describes and extracts targets", () => {
    const p = { id: "a", name: "Prod", host: "h", user: "me", port: 2222 };
    expect(describe(p)).toBe("me@h:2222");
    expect(describe({ host: "h", port: 22 })).toBe("h");
    expect(targetOf(p)).toEqual({ host: "h", user: "me", port: 2222 });
  });
});

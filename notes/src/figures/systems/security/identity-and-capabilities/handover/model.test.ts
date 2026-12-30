// The rules against what Linux 6.18 did: 26 single execs and 40 families of processes.
import assert from "node:assert/strict";
import { test } from "node:test";
import matrix from "../../../../../../content/systems/security/identity-and-capabilities-experiments/execve-matrix.json" with { type: "json" };
import recorded from "../../../../../../content/systems/security/identity-and-capabilities-experiments/trees.json" with { type: "json" };
import { chain, count, execve, family, FILES, key, LAUNCHERS, parse, PORT80, starter, verdict, type Launcher, type Mark, type Proc } from "./model.ts";

const big = (h: string) => BigInt(`0x${h}`);
const same = (got: Proc, want: Record<string, string | number>, at: string) =>
  assert.deepEqual(
    [got.inh, got.perm, got.eff, got.bset, got.amb, got.ruid, got.euid],
    [...["Inh", "Prm", "Eff", "Bnd", "Amb"].map((k) => big(want[k] as string)), want.ruid, want.euid], at);

test("26 recorded execs", () => {
  assert.equal(matrix.cases.length, 26);
  for (const { name, before: b, file: f, after } of matrix.cases) {
    const got = execve(
      { ruid: b.ruid, euid: b.euid, inh: big(b.inh), perm: big(b.perm), eff: big(b.eff), bset: big(b.bset), amb: big(b.amb), nnp: b.nnp, noroot: b.noroot },
      { suid: f.suid, fP: big(f.fP), fI: big(f.fI), fE: f.fE });
    if ("execve_errno" in after) assert.equal(got, null, name);
    else same(got!, after as never, name);
  }
});

test("40 recorded families, Noor, and a cut bounding set", () => {
  assert.equal(Object.keys(recorded.trees).length, 40);
  for (const [k, want] of Object.entries(recorded.trees)) {
    const [who, file, nnp] = k.split("/");
    chain(starter(who as Launcher, nnp === "1"), file as Mark).forEach((p, i) => {
      same(p, want[i], `${k} process ${i}`);
      assert.equal((p.eff & PORT80) !== 0n, want[i].bind80 === 0, `${k} process ${i} binding port 80`);
    });
  }
  for (const [file, want] of Object.entries(recorded.noor)) same(chain(starter("noor", false), file as Mark)[0], want, `noor ${file}`);
  for (const [who, want] of Object.entries(recorded.bounded)) chain(starter(who as Launcher, false, PORT80), "plain").forEach((p, i) => same(p, want[i], `bounded ${who} ${i}`));
});

const counts = (s: string) => family(parse(s)!).map((r) => count(r.mask)).join(" ");

test("what the text says about the figure", () => {
  // launcher, server, helper, tool, Noor's shell, Noor's server
  assert.equal(counts("holds/suid/0"), "1 40 40 40 0 40");
  assert.equal(counts("holds/plain/0"), "1 0 0 40 0 0");
  assert.equal(counts("holds/ep/0"), "1 1 0 40 0 1");
  assert.equal(counts("inherit/plain/0"), "1 0 0 40 0 0");
  assert.equal(counts("inherit/ei/0"), "1 1 0 40 0 0");
  assert.equal(counts("ambient/plain/0"), "1 1 1 40 0 0");
  assert.equal(counts("ambient/plain/1"), "1 1 1 1 0 0");
  assert.equal(counts("holds/ep/1"), "1 1 0 0 0 1");
  assert.equal(counts("root/plain/0"), "40 40 40 40 0 0");
  const alone = Object.keys(LAUNCHERS).flatMap((l) => Object.keys(FILES).flatMap((f) => [0, 1].map((n) => `${l}/${f}/${n}`))).filter((s) => counts(s).endsWith(" 1 0 0 0 0"));
  assert.deepEqual(alone, ["inherit/ei/1", "ambient/ei/1"]);
});

test("every row gives a reason that fits its count", () => {
  for (const l of Object.keys(LAUNCHERS)) for (const f of Object.keys(FILES)) for (const n of [0, 1]) {
    const s = parse(`${l}/${f}/${n}`)!;
    assert.equal(key(s), `${l}/${f}/${n}`);
    for (const r of family(s)) {
      assert.ok(r.why, key(s));
      if (r.depth) assert.equal(/nobody|nothing|no mark|doesn’t/.test(r.why), r.mask === 0n, `${key(s)} ${r.name}: ${r.why}`);
    }
    assert.equal(verdict(s).includes("Noor can’t"), ["inherit/ei/1", "ambient/ei/1"].includes(key(s)), key(s));
  }
  assert.equal(parse("root/nope/0"), null);
  assert.equal(parse(""), null);
});

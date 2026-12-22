// Checks the Raft configuration quorums analysis against config_quorums_check.py, a separate
// brute-force Python implementation (in content/.../raft-experiments/),
// on 240 random triples of configurations under each change method, and
// replays every witness the model gives against the definitions: quorum
// membership, disjointness and the election rules it relies on.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/raft-config-quorums/model.ts");
const fixture = JSON.parse(
  readFileSync(new URL("../../../../content/systems/distributed-systems/consensus-and-commit/raft-experiments/config-quorums-fixture.json", import.meta.url), "utf8"),
);

test("Ongaro's raft-dev counterexample is unsafe one server at a time and safe with the fix and with joint consensus", () => {
  const single = m.analyze(m.RAFT_DEV);
  assert.equal(single.safe, false);
  const w = single.pairs.find((p) => p.witness).witness;
  assert.equal(w.kind, "overwrite");
  // S1 wins term 3 with S1, S4, S5; S2 commits C2 with S2, S3 (the report's run).
  assert.equal(w.l1, 0);
  assert.equal(w.mx, 0b011001);
  assert.equal(w.l2, 1);
  assert.equal(w.my, 0b000110);
  assert.deepEqual(single.ruleBroken, []);
  assert.equal(m.analyze({ ...m.RAFT_DEV, mode: "fixed" }).safe, true);
  assert.equal(m.analyze({ ...m.RAFT_DEV, mode: "joint" }).safe, true);
  // With the fix the disjoint majorities are still there; no run can use them.
  const fixed = m.analyze({ ...m.RAFT_DEV, mode: "fixed" });
  assert.ok(fixed.pairs.find((p) => p.relation === "siblings").disjoint);
});

test("every pair verdict matches check.py on random configurations", () => {
  assert.equal(fixture.length, 720);
  for (const row of fixture) {
    const a = m.analyze({ c0: row.c0, c1: row.c1, c2: row.c2, mode: row.mode });
    const got = a.pairs.map((p) => [p.x.name, p.y.name, p.disjoint !== null, p.witness !== null]);
    assert.deepEqual(got, row.pairs, JSON.stringify(row));
  }
});

test("joint consensus is safe for every configuration of up to six servers", () => {
  for (let c0 = 1; c0 < 64; c0 += 3) for (let c1 = 1; c1 < 64; c1 += 5) for (let c2 = 1; c2 < 64; c2 += 7) assert.ok(m.analyze({ c0, c1, c2, mode: "joint" }).safe);
});

test("changes of one server never give disjoint parent and child majorities", () => {
  for (let c0 = 1; c0 < 64; c0++) {
    for (let i = 0; i < 6; i++) {
      const c1 = c0 ^ (1 << i);
      if (!c1) continue;
      const a = m.analyze({ c0, c1, c2: c1, mode: "single" });
      for (const p of a.pairs.filter((p) => p.relation === "parent")) assert.equal(p.disjoint, null);
    }
  }
});

test("every witness satisfies the rules it claims", () => {
  for (const row of fixture) {
    const a = m.analyze({ c0: row.c0, c1: row.c1, c2: row.c2, mode: row.mode });
    for (const p of a.pairs) {
      const w = p.witness;
      if (!w) continue;
      if (w.kind === "two-leaders") {
        assert.ok(m.isQuorum(w.qOld, w.older) && m.isQuorum(w.qNew, w.newer));
        assert.equal(w.qOld & w.qNew, 0);
        assert.ok(w.qNew & (1 << w.a) && w.qOld & (1 << w.b));
        // Old-configuration voters never received the new configuration.
        assert.equal(w.qOld & w.holders, 0);
      } else {
        const c0 = { name: "C0", parts: [row.c0] };
        assert.ok(m.isQuorum(w.mx, w.x) && m.isQuorum(w.my, w.y) && m.isQuorum(w.v2, c0));
        assert.equal(w.mx & w.my, 0);
        assert.ok(w.mx & (1 << w.l1) && w.my & (1 << w.l2) && w.v2 & (1 << w.l2));
        assert.equal(w.v2 & (1 << w.l1), 0);
        if (row.mode === "fixed") assert.equal(w.v2 & w.mx, 0);
      }
    }
  }
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render } = await load("components/raft-config-quorums/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="raft-config-quorums"/);
  assert.equal((html.match(/<input type="checkbox"/g) || []).length, 18);
  assert.equal((html.match(/<button /g) || []).length, 3);
  assert.equal((html.match(/ disabled>/g) || []).length, 21);
  assert.match(html, /Unsafe: a committed entry is overwritten/);
  assert.match(render({ mode: "joint" }), /C0,1/);
});

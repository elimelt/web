// Checks the replica placement model's failure enumeration against
// enumerate.py, a separate Python brute force beside the distributed data
// preface, on 150 random placements; checks the random placement against
// the closed form for the expected number of pairs and triples that lose
// data; checks the three presets' counts; and checks that render() is the
// finished figure with its controls disabled.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/replica-placement-bins/model.ts");
const r = await load("components/replica-placement-bins/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/databases/distributed-data/preface-replica-placement-bins/fixtures.json"), "utf8"),
);

test("failure table and per-pair losses match the Python brute force", () => {
  assert.equal(fixtures.length, 150);
  for (const f of fixtures) {
    const rows = m.failureTable(f.pl).map((x) => [x.k, x.majoritySets, x.allSets, x.worst]);
    assert.deepEqual(rows, f.rows);
    for (const pair of m.subsets(2)) assert.deepEqual(m.lossFor(f.pl, pair).majority, f.pairs[pair.join(",")]);
  }
});

test("random rack-aware placement matches the closed form", () => {
  const want = m.randomExpectation();
  // 6 (1 - (15/18)^12) + 9 (1 - (14/18)^12) and 18 (1 - (17/18)^12), written out again.
  assert.ok(Math.abs(want.pairs - (6 * (1 - (15 / 18) ** 12) + 9 * (1 - (14 / 18) ** 12))) < 1e-12);
  assert.ok(Math.abs(want.triples - 18 * (1 - (17 / 18) ** 12)) < 1e-12);
  assert.equal(m.VALID_TRIPLES.length, 18);
  const rnd = mulberry32(42);
  const N = 4000;
  let pairs = 0;
  let triples = 0;
  for (let i = 0; i < N; i++) {
    const pl = m.random(rnd);
    assert.equal(m.violations(pl).length, 0, "random placements are rack-aware");
    pairs += m.subsets(2).filter((s) => m.lossFor(pl, s).majority.length).length;
    triples += m.subsets(3).filter((s) => m.lossFor(pl, s).all.length).length;
  }
  // Standard errors are below 0.02 and 0.03 here; allow about four of them.
  assert.ok(Math.abs(pairs / N - want.pairs) < 0.08, `pairs ${pairs / N} vs ${want.pairs}`);
  assert.ok(Math.abs(triples / N - want.triples) < 0.12, `triples ${triples / N} vs ${want.triples}`);
});

test("presets: ring and copysets are balanced and rack-aware, with the expected losses", () => {
  const ring = m.ring();
  const cs = m.copysets();
  for (const pl of [ring, cs]) {
    assert.deepEqual(m.load(pl), [6, 6, 6, 6, 6, 6]);
    assert.equal(m.violations(pl).length, 0);
  }
  assert.deepEqual(m.failureTable(ring).map((x) => [x.majoritySets, x.allSets, x.worst]), [[0, 0, 0], [12, 0, 4], [20, 6, 6]]);
  assert.deepEqual(m.failureTable(cs).map((x) => [x.majoritySets, x.allSets, x.worst]), [[0, 0, 0], [6, 0, 6], [20, 2, 6]]);
  assert.deepEqual(m.failureTable(m.tray()).map((x) => x.majoritySets), [0, 0, 0]);
});

test("violations: two copies on a node, all copies in a rack", () => {
  let pl = m.ring();
  pl = m.move(pl, 0, pl[1]);
  assert.deepEqual(m.violations(pl), [{ part: 0, kind: "node", where: pl[1] }]);
  pl = m.ring();
  pl = m.move(m.move(m.move(pl, 0, 0), 1, 1), 2, 2);
  assert.deepEqual(m.violations(pl), [{ part: 0, kind: "rack", where: 0 }]);
});

test("render is the finished figure with every control disabled", () => {
  const html = r.render();
  assert.match(html, /<figure class="replica-placement-bins">/);
  assert.equal((html.match(/name="chip"/g) || []).length, 36);
  assert.match(html, /\(balanced\)/);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "every button starts disabled");
});

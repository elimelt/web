// Checks the join-order figure's dynamic programming against brute force:
// every ordered join tree over Q5's six relations is enumerated here,
// independently of the model's own enumeration, and the cheapest
// Cartesian-product-free tree must cost what the DP finds, under the
// estimates and under the true sizes. The true sizes were counted twice by
// join-experiments/tpch_q5.py (SQLite COUNT(*) and pandas merges); here they
// are checked for the containment properties a join of foreign keys has.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { load } from "./load.mjs";

const m = await load("components/join-order-dp/model.ts");
const { render } = await load("components/join-order-dp/render.ts");
const data = JSON.parse(readFileSync(new URL("../../../../content/systems/databases/join-experiments/tpch_q5.json", import.meta.url)));

// Edges from the data file, as sets of relation letters.
const edges = data.edges.map(([a, , b]) => [a, b]);
const linkedSets = (x, y) => edges.some(([a, b]) => (x.has(a) && y.has(b)) || (x.has(b) && y.has(a)));

/** Every ordered binary tree over the given letters: (2n-2)!/(n-1)! of them. */
function ordered(letters) {
  if (letters.length === 1) return [{ set: new Set(letters), joins: [], cross: false, shape: letters[0] }];
  const out = [];
  const n = letters.length;
  for (let s = 1; s < (1 << n) - 1; s++) {
    const l = letters.filter((_, i) => (s >> i) & 1);
    const r = letters.filter((_, i) => !((s >> i) & 1));
    for (const a of ordered(l)) for (const b of ordered(r)) {
      const set = new Set([...a.set, ...b.set]);
      out.push({ set, joins: [...a.joins, ...b.joins, set], cross: a.cross || b.cross || !linkedSets(a.set, b.set), shape: `(${a.shape} ${b.shape})` });
    }
  }
  return out;
}

const KEYS = ["R", "N", "C", "S", "O", "L"];
const all = ordered(KEYS);
const maskOf = (set) => KEYS.reduce((acc, k, i) => (set.has(k) ? acc | (1 << i) : acc), 0);

test("brute force enumerates 30,240 ordered trees, 945 unordered", () => {
  assert.equal(all.length, 30240);
  assert.equal(new Set(all.map((t) => t.shape)).size, 30240);
  assert.equal(m.allTrees(m.FULL).length, 945);
  assert.equal(m.allTrees(m.FULL).filter(m.leftDeep).length, 360);
});

for (const [name, card] of [["estimates", m.estimate], ["true sizes", m.truth]]) {
  test(`DP finds the brute-force optimum without Cartesian products (${name})`, () => {
    const costOf = (t) => t.joins.reduce((s, set) => s + card(maskOf(set)), 0);
    const best = Math.min(...all.filter((t) => !t.cross).map(costOf));
    const table = m.dp(card);
    assert.ok(Math.abs(table.get(m.FULL).cost - best) <= 1e-9 * best);
    const plan = m.planOf(table, m.FULL);
    assert.ok(Math.abs(m.cost(plan, card) - best) <= 1e-9 * best);
    assert.ok(!m.hasCross(plan));
  });

  test(`ranks match brute force (${name})`, () => {
    // Ordered trees count each unordered tree 2^5 times, so ranks scale by 32.
    const costs = all.map((t) => t.joins.reduce((s, set) => s + card(maskOf(set)), 0)).sort((a, b) => a - b);
    const ranking = m.ranking(card);
    for (const t of m.allTrees(m.FULL).filter((_, i) => i % 37 === 0)) {
      const c = m.cost(t, card);
      const below = costs.filter((x) => x < c * (1 - 1e-12)).length;
      assert.equal(m.rankOf(ranking.costs, c) - 1, below / 32);
    }
  });
}

test("true sizes: Q5's result and foreign-key containment", () => {
  const t = data.true;
  // Every lineitem has one order, one supplier; every order one customer.
  assert.equal(t.SL, data.stats.rows.L);
  assert.equal(t.OL, t.COL);
  assert.equal(t.CO, t.O);
  // Cartesian products multiply: region x lineitem.
  assert.equal(m.truth(1 | (1 << 5)), t.R * t.L);
  // Adding a filtered dimension can only shrink a join along foreign keys.
  assert.ok(t.RNCSOL <= t.NCSOL && t.NCSOL <= t.CSOL);
  assert.equal(Object.keys(t).length, [...Array(64).keys()].filter((x) => x && m.connected(x)).length);
});

test("estimates follow the System R formulas", () => {
  const s = data.stats;
  const est = m.estimate(m.FULL);
  const base = (s.rows.R / 5) * s.rows.N * s.rows.C * s.rows.S * (s.rows.O * 365) / (s.o_orderdate_max - s.o_orderdate_min) * s.rows.L;
  const sel = 1 / 1500 / 15000 / 100 / 25 / 25 / 5;
  assert.ok(Math.abs(est - base * sel) < 1e-9 * est);
});

test("render returns the finished figure with controls disabled", () => {
  const html = render({});
  assert.match(html, /<figure class="join-order-dp">/);
  assert.match(html, /rank <b>\d+<\/b> of 945/);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "every button starts disabled");
  assert.equal((html.match(/name="chip"/g) || []).length, 30);
});

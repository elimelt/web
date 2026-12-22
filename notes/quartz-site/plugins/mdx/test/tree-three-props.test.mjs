// Checks the two-out-of-three figure against independent computations: every
// one of the 2^15 graphs on six labelled vertices is classified again with a
// union-find, the cycle the figure draws is checked edge by edge, no graph
// has exactly two of the three properties, the number of trees is Cayley's
// 6^4, and the leaf formula holds on every tree.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/tree-three-props/model.ts");
const r = await load("components/tree-three-props/render.ts");

function unionFind(mask) {
  const parent = [0, 1, 2, 3, 4, 5];
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  let cyclic = false;
  let edges = 0;
  m.EDGES.forEach(([u, v], k) => {
    if (!((mask >> k) & 1)) return;
    edges += 1;
    const a = find(u);
    const b = find(v);
    if (a === b) cyclic = true;
    else parent[a] = b;
  });
  const roots = new Set([0, 1, 2, 3, 4, 5].map(find));
  return { connected: roots.size === 1, acyclic: !cyclic, edges, same: (x, y) => find(x) === find(y) };
}

test("every graph agrees with a union-find and has a valid cycle when cyclic", () => {
  for (let mask = 0; mask <= m.ALL; mask++) {
    const a = m.analyze(mask);
    const u = unionFind(mask);
    assert.equal(a.connected, u.connected, `mask ${mask}`);
    assert.equal(a.acyclic, u.acyclic, `mask ${mask}`);
    assert.equal(a.m, u.edges);
    for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) assert.equal(a.comp[x] === a.comp[y], u.same(x, y));
    if (!a.acyclic) {
      const c = a.cycle;
      assert.ok(c.length >= 3 && new Set(c).size === c.length, `mask ${mask} cycle ${c}`);
      c.forEach((x, i) => assert.ok(m.has(mask, m.edgeIndex(x, c[(i + 1) % c.length])), `mask ${mask} cycle ${c}`));
    }
  }
});

test("no graph has exactly two of the three properties", () => {
  const totals = m.patternTotals();
  for (const p of [3, 5, 6]) assert.equal(totals[p], 0);
  assert.equal(totals.reduce((s, x) => s + x), 2 ** 15);
});

test("the trees are Cayley's 6^4, and each satisfies the leaf formula", () => {
  let trees = 0;
  for (let mask = 0; mask <= m.ALL; mask++) {
    const a = m.analyze(mask);
    if (!a.tree) continue;
    trees += 1;
    assert.equal(a.leaves.length, m.leafFormula(a).value);
  }
  assert.equal(trees, 6 ** 4);
  assert.equal(m.patternTotals()[7], trees);
});

test("the example is the note's tree, with leaves d, e and f", () => {
  const a = m.analyze(m.EXAMPLE);
  assert.ok(a.tree);
  assert.deepEqual(a.leaves.map((v) => m.NAMES[v]), ["d", "e", "f"]);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="ttp"/);
  assert.equal((html.match(/class="ttp-edge/g) ?? []).length, 15);
  assert.equal((html.match(/aria-disabled="true"/g) ?? []).length, 15);
  assert.equal((html.match(/<button[^>]* disabled/g) ?? []).length, 2);
  assert.match(html, /All three hold: a tree\./);
  assert.match(html, /1,296/);
  assert.doesNotMatch(html, /tabindex="0"/);
});

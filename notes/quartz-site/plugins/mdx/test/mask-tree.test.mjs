// Checks the constrained-decoding figure against independent references: the
// distributions distortion.py computed in Python from the same recorded trees,
// brute-force enumeration of every token path on random trees, and the
// identities that make exact conditioning a probability distribution.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const model = await load("components/mask-tree/model.ts");
const comp = await load("components/mask-tree/component.ts");
const tree = JSON.parse(readFileSync(new URL("../../../../content/ml/serving-systems/structured-output/figure.json", import.meta.url)));
const K = tree.words.length;

const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

function randomTree(r, n, K) {
  // nodes in BFS order; each node gets a few children among later nodes
  const rows = Array.from({ length: n }, () => ({ cont: [], term: {} }));
  let next = 1;
  for (let i = 0; i < n; i++) {
    const kids = Math.floor(r() * 3);
    let left = 1;
    for (let j = 0; j < kids && next < n; j++) {
      const p = r() * left * 0.6;
      left -= p;
      rows[i].cont.push([next++, p]);
    }
    if (r() < 0.6) {
      const k = Math.floor(r() * K);
      const p = r() * left * 0.8;
      rows[i].term[k] = p;
    }
  }
  return rows;
}

function brute(rows, K) {
  const exact = new Array(K).fill(0);
  const masked = new Array(K).fill(0);
  const walk = (i, pe, pm) => {
    const z = model.allowed(rows[i]);
    for (const [c, p] of rows[i].cont) walk(c, pe * p, z > 0 ? (pm * p) / z : 0);
    for (const k in rows[i].term) {
      exact[k] += pe * rows[i].term[k];
      if (z > 0) masked[k] += (pm * rows[i].term[k]) / z;
    }
  };
  walk(0, 1, 1);
  const se = exact.reduce((a, b) => a + b, 0);
  const sm = masked.reduce((a, b) => a + b, 0);
  return { exact: exact.map((x) => x / se), masked: masked.map((x) => x / sm) };
}

test("recorded prompts reproduce the Python distributions", () => {
  assert.ok(tree.prompts.length >= 2);
  for (const pr of tree.prompts) {
    const s = model.solve(pr.rows, K);
    for (let k = 0; k < K; k++) {
      assert.ok(Math.abs(s.exact[k] - pr.exact[k]) < 1e-8, `exact ${pr.word} ${k}`);
      assert.ok(Math.abs(s.masked[k] - pr.masked[k]) < 1e-8, `masked ${pr.word} ${k}`);
    }
  }
});

test("both distributions sum to one and agree with brute force on random trees", () => {
  const r = rng(7);
  for (let t = 0; t < 200; t++) {
    const rows = randomTree(r, 3 + Math.floor(r() * 40), 5);
    const any = rows.some((x) => Object.keys(x.term).length);
    if (!any) continue;
    const reachable = model.future(rows)[0] > 0;
    if (!reachable) continue;
    const s = model.solve(rows, 5);
    const b = brute(rows, 5);
    assert.ok(Math.abs(s.exact.reduce((a, c) => a + c, 0) - 1) < 1e-12);
    for (let k = 0; k < 5; k++) {
      assert.ok(Math.abs(s.exact[k] - b.exact[k]) < 1e-12);
      assert.ok(Math.abs(s.masked[k] - b.masked[k]) < 1e-12);
    }
  }
});

test("choices at every recorded node are distributions under both rules", () => {
  for (const pr of tree.prompts) {
    const s = model.solve(pr.rows, K);
    for (let i = 0; i < pr.rows.length; i++) {
      if (s.c[i] <= 0) continue;
      const { list } = model.choices(pr.rows, s.c, i);
      const m = list.reduce((a, c) => a + c.masked, 0);
      const e = list.reduce((a, c) => a + c.exact, 0);
      assert.ok(Math.abs(m - 1) < 1e-9, `masked at ${i}`);
      assert.ok(Math.abs(e - 1) < 1e-9, `exact at ${i}`);
    }
  }
});

test("exact sampling's reach equals the product of its per-step choices", () => {
  const pr = tree.prompts[0];
  const s = model.solve(pr.rows, K);
  for (let i = 1; i < pr.rows.length; i++) {
    const path = model.pathTo(tree.parent, i);
    let prod = 1;
    for (let j = 1; j < path.length; j++) {
      const { list } = model.choices(pr.rows, s.c, path[j - 1]);
      prod *= list.find((c) => c.kind === "cont" && c.target === path[j]).exact;
    }
    assert.ok(Math.abs(prod - s.reachExact[i]) < 1e-9);
  }
});

test("the build renders disabled controls and the first prompt", async () => {
  const html = comp.render({ prompt: 1, caption: "x < y" });
  assert.match(html, /<figure class="mt"/);
  assert.match(html, /data-prompt="1"/);
  assert.ok(!/<button(?![^>]*disabled)/.test(html), "every button starts disabled");
  assert.match(html, /x &lt; y/);
});

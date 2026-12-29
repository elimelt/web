// Against the distributions distortion.py computed in Python from the same
// recorded trees, and against sampling identities on random trees.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { allowed, drawing, future, paths, words, type Row, type Tree } from "./model.ts";
import { branchesSvg, chance, percent, render } from "./render.ts";

const file = new URL("../../../../../../content/ml/serving-systems/structured-output/figure.json", import.meta.url);
const tree = JSON.parse(readFileSync(file, "utf8")) as Tree;
const near = (a: number, b: number, e: number, what = "") => assert.ok(Math.abs(a - b) < e, `${what} ${a} ${b}`);

test("the recorded places give the distributions computed in Python", () => {
  for (const p of tree.prompts) {
    const w = words(p.rows, tree.words.length);
    p.exact.forEach((x, k) => near(w.exact[k], x, 1e-8, "exact"));
    p.masked.forEach((x, k) => near(w.masked[k], x, 1e-8, "masked"));
  }
});

test("on random trees both questions match a node-by-node calculation, and differ by at most 1 - P(L)", () => {
  let seed = 7;
  const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let trial = 0; trial < 300; trial++) {
    const n = 3 + Math.floor(r() * 40);
    const rows: Row[] = Array.from({ length: n }, () => ({ cont: [], term: {} }));
    let next = 1;
    for (let i = 0; i < n; i++) {
      let left = 1;
      for (let j = 0; j < 3 && next < n; j++) {
        const p = r() * left * 0.6;
        left -= p;
        rows[i].cont.push([next++, p]);
      }
      // Every node without children ends a word, so the filter never gets stuck.
      if (r() < 0.6 || !rows[i].cont.length) rows[i].term[Math.floor(r() * 5)] = (0.1 + 0.8 * r()) * left;
    }
    const c = future(rows);
    const masked = new Array<number>(5).fill(0);
    const exact = new Array<number>(5).fill(0);
    const [m, e] = [new Array<number>(n).fill(0), new Array<number>(n).fill(0)];
    m[0] = e[0] = 1;
    for (let i = 0; i < n; i++) {
      for (const [j, p] of rows[i].cont) {
        m[j] += (m[i] * p) / allowed(rows[i]);
        e[j] += (e[i] * p * c[j]) / c[i];
      }
      for (const k in rows[i].term) {
        masked[Number(k)] += (m[i] * rows[i].term[k]) / allowed(rows[i]);
        exact[Number(k)] += (e[i] * rows[i].term[k]) / c[i];
      }
    }
    const w = words(rows, 5);
    let distance = 0;
    for (let k = 0; k < 5; k++) {
      near(w.masked[k], masked[k], 1e-12, "masked");
      near(w.exact[k], exact[k], 1e-12, "exact");
      distance += Math.abs(masked[k] - exact[k]) / 2;
    }
    near(masked.reduce((a, b) => a + b), 1, 1e-12, "sum");
    assert.ok(distance <= 1 - c[0] + 1e-12);
  }
});

test("a drawing accounts for the whole output, and each branch is its two factors", () => {
  tree.prompts.forEach((p, k) => {
    const d = drawing(tree, k);
    for (const q of ["masked", "exact"] as const) near(d.branches.reduce((s, b) => s + b[q], 0) + d.other[q], 1, 1e-9, q);
    const c = future(p.rows)[0];
    for (const b of d.branches) {
      const all = paths(p.rows).filter((x) => tree.pieces[x.nodes[0]] === b.piece);
      near(all.reduce((s, x) => s + x.masked, 0), b.p / (1 - d.removed), 1e-9, "p × yes");
      near(all.reduce((s, x) => s + x.exact, 0), (b.p * b.c) / c, 1e-9, "p × c");
    }
    assert.ok(!/NaN|undefined/.test(render([d])) && !/NaN/.test(branchesSvg(d, 0.4)));
  });
});

test("the numbers in the text", () => {
  const d = drawing(tree, 0);
  const total = (w: string) => d.totals.find((t) => t.word === w)!;
  assert.deepEqual([percent(total("int").masked), percent(total("any").masked), percent(total("any").exact)], ["77%", "13%", "99%"]);
  const branch = d.branches.find((b) => b.piece === "▁in")!;
  assert.deepEqual([percent(branch.p), chance(branch.c), percent(d.removed)], ["6.0%", "1 in 320,000", "92%"]);
  const last = drawing(tree, 3);
  assert.ok(last.totals.find((t) => t.word === "string")!.masked > 0.998);
});

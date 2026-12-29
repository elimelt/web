import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { addCut, attend, merge, moveCut, off, pieces, run } from "./model.ts";
import { REACH, rowOf, shareLabel, sharesHtml } from "./render.ts";

const folder = new URL("../../../../../../content/ml/serving-systems/attention-kernels/", import.meta.url);
const json = (name: string | URL) => JSON.parse(readFileSync(new URL(name, folder), "utf8"));
const data = JSON.parse(readFileSync(new URL("./row.json", import.meta.url), "utf8"));
const python = json("merge-check.json").typical;
const row = rowOf(data);

test("the row is the recorded one", () => {
  assert.deepEqual(data, json("figure.json").typical);
});

test("plain means are as wrong as NumPy says", () => {
  for (const [name, error] of Object.entries<number>(python.plain_mean_error)) {
    const o = name === "dealt 4" ? run(row, [64, 128, 192], true) : run(row, name.split(",").map(Number));
    assert.ok(Math.abs(o.plainOff - error) < 1e-10, name);
  }
});

test("any cuts, any order, any grouping merge to NumPy's output", () => {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let t = 0; t < 60; t++) {
    const k = 1 + Math.floor(random() * 8);
    const piles: number[][] = Array.from({ length: k }, () => []);
    for (let key = 0; key < row.keys; key++) piles[Math.floor(random() * k)].push(key);
    const parts = piles.filter((p) => p.length).map((p) => attend(row, p));
    while (parts.length > 1) {
      const [a] = parts.splice(Math.floor(random() * parts.length), 1);
      const i = Math.floor(random() * parts.length);
      parts[i] = merge(a, parts[i]);
    }
    assert.ok(off(parts[0].out, row.ref) < 2e-14);
  }
});

test("what the text says about cuts", () => {
  const one = Array.from({ length: 255 }, (_, i) => run(row, [i + 1]));
  const best = one.reduce((b, o, i) => (o.plainOff < one[b].plainOff ? i : b), 0) + 1;
  assert.equal(best, python.best_single_cut[0]);
  assert.equal(best, 1);
  assert.equal(one[0].plainOff.toFixed(2), "0.54");
  assert.equal(one[0].share[0].toFixed(2), "0.75");
  assert.match(shareLabel(row.keys, [1], one[0].share, false), /Heaviest: key 1, 75%$/);
  assert.equal(run(row, [64, 128, 192], true).plainOff.toFixed(1), "1.1");
  const [first, second] = row.scores.toSorted((a, b) => b - a);
  assert.equal(row.scores[0], first);
  assert.equal((first - second).toFixed(1), "4.7");
  assert.equal(Math.exp(first - second).toFixed(0), "108");
  for (const o of one) for (const v of [...o.plain, ...o.merged]) assert.ok(Math.abs(v) < REACH);
});

test("the heaviest piece shows its number however narrow it is", () => {
  const labels = (cuts: number[]) => sharesHtml(row.keys, cuts, run(row, cuts).share, false);
  assert.match(labels([1]), /^<li class="ak-top ak-first"[^>]*><b>75%/);
  // The piece beside it keeps its number too: five cuts, and the shares add up.
  assert.match(labels([1, 33, 65, 129, 193]), /class="ak-beside"[^>]*><b>8\.0%/);
  assert.match(labels([31]), /ak-top/);
  assert.doesNotMatch(labels([64, 128, 192]), /ak-top|ak-beside/);
});

test("cuts stay apart", () => {
  assert.deepEqual(moveCut([10, 20], 0, 90, 256), [19, 20]);
  assert.deepEqual(moveCut([10, 20], 1, 999, 256), [10, 255]);
  assert.deepEqual(addCut([64], 256), [64, 160]);
  assert.deepEqual(pieces(5, [2]), [[0, 1], [2, 3, 4]]);
  assert.deepEqual(pieces(5, [2], true), [[0, 2, 4], [1, 3]]);
});

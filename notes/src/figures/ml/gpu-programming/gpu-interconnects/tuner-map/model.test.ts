import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { GPUS, SIZES, estimates } from "./model.ts";

// The tuner's formula written out again by hand, for DGX H100 with the channels
// assumed in experiments/tuner/main.cc, against what the compiled code printed.
const P = ["LL", "LL128", "Simple"];
const TREE = [
  [1, 1, 1, 1, 0.9, 0.8, 0.7, 0.7, 0.7, 0.7, 0.6, 0.5, 0.4, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 0.9, 0.8, 0.8, 0.8, 0.7, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.8, 0.9, 0.9, 0.9, 0.9, 1, 1],
  [0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.8, 0.7, 0.6, 0.6, 0.5, 0.5, 0.5, 0.5, 0.6, 0.7, 0.8, 0.7, 0.7, 0.8, 0.9, 0.9],
];
function byHand(algo: string, proto: string, n: number, size: number): number {
  const m = n / 8;
  const p = P.indexOf(proto);
  const at = Math.min(m === 1 ? 0 : m === 2 ? 1 : 2, 2);
  const [ch, per] = m === 1 ? [12, 30] : [8, 48];
  const llMax = m === 1 ? 141 : [39, 20.4][at - 1];
  const share = n / (2 * (n - 1));
  const lg = Math.log2(m);
  let lat = 0;
  let bw = 0;
  if (algo === "Ring") {
    lat = [6.6, 14, 8.4][p] + (2 * (n - 1) - 2 * (m - 1)) * Math.max([0.6, 1.9, 3.4][p], m > 1 ? [1, 1, 3][p] : 0) + 2 * (m - 1) * [2.7, 4, 14][p];
    bw = [Math.min(llMax, (ch * per) / 2), Math.min(ch * per * 0.92, ch * 36.7), ch * per][p] * share;
    if (p === 2 && m > 1 && size / (2 * ch * n) >= 64) lat *= 1.4;
  } else if (algo === "Tree") {
    lat = [6.8, 14, 8.4][p] + 2 * (7 * [0.6, 1.25, 4][p] + lg * [5, 8.5, 14][p]);
    const bus = Math.min(ch * per * 0.92, ch * [38.7, 41.4, 36][at]);
    bw = [Math.min(bus / 3.8, llMax), Math.min(bus * (m === 1 ? 7 / 9 : 120 / 128), ch * [36.7, 36.7, 29][at]), bus][p] / 2;
    const k = Math.log2(size) - 6;
    if (k < 23) bw *= TREE[p][k];
  } else if (algo === "NVLS") {
    lat = 25;
    bw = 8 * Math.min(50 * 0.85 * (7 / 8) * 2, 60) * share;
  } else {
    lat = 25 + 2 * lg * 20.9;
    bw = 8 * Math.min(48 * 0.85 * (7 / 8) * 2, m === 2 ? 96 : 48, m === 2 ? 57.7 : 45.5) * share;
  }
  return lat + size / (1000 * bw);
}

test("the compiled tuner and the formula written by hand agree everywhere", () => {
  assert.equal(data.rows.length, 56);
  for (const r of data.rows)
    r.us.forEach((t, i) => {
      const h = byHand(r.algo, r.proto, r.gpus, SIZES[i]);
      assert.ok(Math.abs(t / h - 1) < 1e-4, `${r.gpus} ${r.algo} ${r.proto} ${SIZES[i]}: ${t}, by hand ${h}`);
    });
});

test("splitting into delays and bytes leaves neither negative", () => {
  for (const g of GPUS) for (const s of SIZES) for (const e of estimates(g, s, true)) assert.ok(e.steps > 0 && e.bytes > 0, `${g} ${s} ${e.algo}`);
});

test("what the text says of the map", () => {
  const pick = (g: number, s: number, sw = false) => estimates(g, s, sw)[0].algo;
  // The border moves right with more GPUs; one machine never uses the tree.
  const lastTree = GPUS.map((g) => SIZES.filter((s) => pick(g, s) === "Tree").at(-1) ?? 0);
  assert.deepEqual(lastTree, [0, 2 ** 24, 2 ** 24, 2 ** 26, 2 ** 28, 2 ** 30, 2 ** 30, 2 ** 32]);
  for (const g of GPUS) for (let i = 1; i < SIZES.length; i++) assert.ok(!(pick(g, SIZES[i]) === "Tree" && pick(g, SIZES[i - 1]) === "Ring"));
  const one = estimates(8, 2 ** 20, true);
  assert.deepEqual(one.map((e) => [e.algo, e.proto, Math.round(e.steps + e.bytes)]), [["Ring", "LL", 28], ["NVLS", "Simple", 29], ["Tree", "LL128", 45]]);
});

test("the border worked out from delays and bandwidths lies where the map has it", () => {
  const simple = (g: number, a: string) => data.rows.find((r) => r.gpus === g && r.algo === a && r.proto === "Simple")!;
  const border = (g: number) => {
    const [ring, tree] = [simple(g, "Ring"), simple(g, "Tree")];
    return { extra: (ring.lat * 1.4 - tree.lat) / 1e3, perGB: 1 / tree.bw - 1 / ring.bw, ring, tree };
  };
  const size = (g: number) => border(g).extra / border(g).perGB / 1e3;
  const b = border(128);
  assert.deepEqual([b.ring.lat * 1.4, b.tree.lat, b.ring.bw, b.tree.bw].map(Math.round), [1666, 176, 194, 144]);
  assert.ok(Math.abs(size(128) - 0.84) < 0.005 && Math.abs(size(1024) - 7.6) < 0.05, `${size(128)} ${size(1024)} GB`);
  // From 128 GPUs up the sum falls into the map's gap; below, the tree's corrections move the border down.
  for (const g of GPUS.filter((n) => n > 8)) {
    const last = SIZES.filter((s) => estimates(g, s, false)[0].algo === "Tree").at(-1)! / 1e9;
    assert.ok(size(g) > last && (g < 128 || last === SIZES.at(-1)! / 1e9 || size(g) < last * 4), `${g}: ${size(g)} GB, last tree ${last}`);
  }
});

test("an AllReduce for every token", () => {
  const us = (s: number) => { const [e] = estimates(8, s, false); return [e.algo, e.proto, e.steps, e.steps + e.bytes] as const; };
  const [a, p, d, many] = us(2 ** 20);
  const one = us(2 ** 14)[3];
  assert.deepEqual([a, p, d], ["Ring", "LL", 15]);
  assert.deepEqual([many * 0.16, one, one * 0.16].map((v) => v.toFixed(1)), ["4.5", "15.2", "2.4"]);
});

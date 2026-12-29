// The figure's times against closed forms written here, not in Python.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CASES, COSTS, longest, share, time, times } from "./model.ts";
import { render, tracksHtml, verdictHtml } from "./render.ts";

const HBM = 3.35e6; // bytes per µs
const PASSES = 132 * 1.98e3; // per µs
const near = (a: number, b: number, what: string, tol = 2e-3) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a}, not ${b}`);

test("every change has its times, and its case's scale holds them all", () => {
  for (const c of CASES) {
    for (const ch of [{ id: "as" }, ...c.changes]) {
      const t = times(c.id, ch.id);
      for (const k of COSTS) assert.ok(t[k.id] > 0 && share(t[k.id], c) <= 100, `${c.id}/${ch.id}/${k.id}`);
    }
  }
});

test("transpose: least traffic, 33 passes a warp pair or 2", () => {
  const n2 = 8192 ** 2;
  const warps = n2 / 32;
  near(times("transpose").hbm, (2 * n2 * 4) / HBM, "traffic");
  near(times("transpose").shared, (warps * 33) / PASSES, "with conflicts");
  near(times("transpose", "big").shared, times("transpose").shared, "a bigger tile");
  near(times("transpose", "pad").shared, (warps * 2) / PASSES, "padded");
});

test("reduction: passes of the tree by hand", () => {
  // Kernel 1 or 2: 4 warps' worth of passes in five steps, then 2, then 1, three accesses each; 5 more outside the loop.
  const levels = 2 ** 15 + 2 ** 8 + 2 + 1;
  near(times("reduction").shared, (levels * (3 * (5 * 4 + 2 + 1) + 5)) / PASSES, "kernel 1");
  near(times("reduction", "index").shared, times("reduction").shared, "kernel 2");
  near(times("reduction", "halve").shared, (levels * (3 * 8 + 5)) / PASSES, "kernel 3");
  near(times("reduction").hbm, (4 * 2 ** 22 * (1 + 2 / 128)) / HBM, "reading, and the levels above", 1e-2);
});

test("product: loads fall with the tile, 2/T a multiply-add", () => {
  const n = 4096;
  const out = n * n * 2;
  near(times("product").hbm, ((2 / 16) * n ** 3 * 2 + out) / HBM, "16");
  near(times("product", "tile").hbm, ((2 / 128) * n ** 3 * 2 + out) / HBM, "128");
  near(times("product", "tile").issue, (2 * n ** 3) / 989e6, "Tensor Cores");
  near(times("product", "tile").hbm / times("product", "tile").issue, 4.7, "still over the arithmetic", 1e-2);
  near(times("product", "tensor").issue * 2, times("product").issue, "twice the Tensor Cores");
});

test("add and norm", () => {
  const row = 4096 * 2;
  near(times("residual").hbm, (5 * 64 * row + row) / HBM, "apart");
  near(times("residual", "join").hbm, (4 * 64 * row + row) / HBM, "joined");
});

test("the longest of each case, as the text says", () => {
  const top = (c: string, ch?: string) => longest(times(c, ch));
  assert.deepEqual(CASES.map((c) => top(c.id)), ["shared", "issue", "hbm", "launch"]);
  assert.deepEqual(["big", "pad"].map((c) => top("transpose", c)), ["shared", "hbm"]);
  assert.deepEqual(["index", "halve", "sum32"].map((c) => top("reduction", c)), ["issue", "issue", "hbm"]);
  assert.deepEqual(["tensor", "tile"].map((c) => top("product", c)), ["hbm", "hbm"]);
  assert.deepEqual(["graph", "join"].map((c) => top("residual", c)), ["launch", "launch"]);
});

test("markup", () => {
  assert.equal(time(5138), "5.1 ms");
  assert.match(render(), /disabled/);
  assert.match(verdictHtml("transpose", "big"), /as before/);
  for (const c of CASES) for (const ch of c.changes) assert.equal(tracksHtml(c.id, ch.id).match(/kc-top/g)?.length, 1);
});

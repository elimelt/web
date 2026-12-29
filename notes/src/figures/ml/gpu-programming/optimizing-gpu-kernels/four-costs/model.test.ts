// The figure's times against closed forms written here, not in Python.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CASES, COSTS, longest, place, time, times } from "./model.ts";
import { render, tableHtml, tracksHtml, verdictHtml } from "./render.ts";

const HBM = 3.35e6; // bytes per µs
const PASSES = 132 * 1.98e3; // per µs
const near = (a: number, b: number, what: string, tol = 2e-3) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${what}: ${a}, not ${b}`);

test("every change has its times, and one case's scale holds them all", () => {
  for (const c of CASES) {
    for (const ch of [{ id: "as" }, ...c.changes]) {
      const t = times(c.id, ch.id);
      for (const k of COSTS) assert.ok(t[k.id] === 0 || (t[k.id] >= 0.01 && t[k.id] <= 1e4), `${c.id}/${ch.id}/${k.id}`);
    }
  }
  assert.equal(place(0.01), 0);
  assert.equal(place(1e4), 100);
});

test("transpose: least traffic, 33 passes a warp pair or 2, 36 sectors a warp without a tile", () => {
  const n2 = 8192 ** 2;
  const warps = n2 / 32;
  near(times("transpose").hbm, (2 * n2 * 4) / HBM, "traffic");
  near(times("transpose").shared, (warps * 33) / PASSES, "with conflicts");
  near(times("transpose", "big").shared, times("transpose").shared, "a bigger tile");
  near(times("transpose", "pad").shared, (warps * 2) / PASSES, "padded");
  near(times("transpose", "none").hbm, (warps * 36 * 32) / HBM, "no tile");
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

test("add and norm, and the decode layer", () => {
  const row = 4096 * 2;
  near(times("residual").hbm, (5 * 64 * row + row) / HBM, "apart");
  near(times("residual", "join").hbm, (4 * 64 * row + row) / HBM, "joined");
  near(times("residual", "rows").hbm - times("residual", "rowsjoin").hbm, 10, "read saved at 4,096 tokens", 1e-2);
  const weights = 4 * 4096 ** 2 + 3 * 4096 * 11008;
  const cache = 2 * 1024 * 4096;
  near(times("decode").hbm, ((weights + cache) * 2) / HBM, "weights and cache", 1e-2);
  near(times("decode", "int8").hbm, (weights + cache * 2) / HBM, "8 bits", 1e-2);
  near(times("decode", "batch").hbm, ((weights / 16 + cache) * 2) / HBM, "a batch", 2e-2);
});

test("the longest of each case, as the text says", () => {
  const top = (c: string, ch?: string) => longest(times(c, ch));
  assert.deepEqual(CASES.map((c) => top(c.id)), ["shared", "issue", "hbm", "launch", "hbm"]);
  assert.deepEqual(["none", "big", "pad"].map((c) => top("transpose", c)), ["hbm", "shared", "hbm"]);
  assert.deepEqual(["index", "halve", "fixed", "sum32"].map((c) => top("reduction", c)), ["issue", "issue", "shared", "hbm"]);
  assert.deepEqual(["tensor", "tile", "share"].map((c) => top("product", c)), ["hbm", "hbm", "issue"]);
  assert.deepEqual(["graph", "join", "rows", "rowsjoin"].map((c) => top("residual", c)), ["launch", "launch", "hbm", "hbm"]);
  assert.deepEqual(["fuse", "int8", "batch"].map((c) => top("decode", c)), ["hbm", "hbm", "hbm"]);
});

test("markup", () => {
  assert.equal(time(5138), "5.1 ms");
  assert.equal(time(0), "none");
  assert.match(render(), /disabled/);
  assert.match(verdictHtml("transpose", "big"), /as before/);
  for (const c of CASES) for (const ch of c.changes) assert.equal(tracksHtml(c.id, ch.id).match(/kc-top/g)?.length, 1);
  assert.equal(tableHtml().match(/<tr/g)?.length, 1 + CASES.reduce((n, c) => n + 1 + c.changes.length, 0));
});

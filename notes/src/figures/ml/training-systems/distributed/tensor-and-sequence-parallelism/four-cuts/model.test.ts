import assert from "node:assert/strict";
import { test } from "node:test";
import { CUTS, GPUS, TOKENS, WIDTH, gelu, inputs, matmul, map, run, slope, times, unsplit, whole, type Matrix } from "./model.ts";

const far = (a: Matrix, b: Matrix): number => Math.max(...a.flatMap((r, i) => r.map((v, j) => Math.abs(v - b[i][j]))));

test("every cut gives the unsplit answer and gradient at every tile", () => {
  for (let seed = 1; seed < 30; seed++) {
    const x = inputs(seed);
    const one = unsplit(x);
    for (const [a, b] of CUTS) {
      const f = run(a, b, "forward", x).tiles;
      [x.X, x.X, one.U, one.Y, one.Z, one.Z].forEach((want, i) => assert.ok(far(whole(f[i]), want) < 1e-13, `${a} ${b} forward ${i}`));
      const g = run(a, b, "backward", x).tiles;
      [one.dX, one.dX, one.dU, one.dY, x.dZ, x.dZ].forEach((want, i) => assert.ok(far(whole(g[i]), want) < 1e-13, `${a} ${b} backward ${i}`));
    }
  }
});

test("the unsplit gradient agrees with finite differences", () => {
  const x = inputs();
  const loss = (X: Matrix) => matmul(map(matmul(X, x.A), gelu), x.B).reduce((s, r, i) => s + r.reduce((q, v, j) => q + v * x.dZ[i][j], 0), 0);
  const { dX } = unsplit(x);
  for (let i = 0; i < TOKENS; i++)
    for (let j = 0; j < WIDTH; j++) {
      const at = (d: number) => loss(x.X.map((r, k) => r.map((v, l) => (k === i && l === j ? v + d : v))));
      assert.ok(Math.abs((at(1e-5) - at(-1e-5)) / 2e-5 - dX[i][j]) < 1e-8);
    }
});

test("units and messages, against split_costs.py's search and the text", () => {
  const f = CUTS.map(([a, b]) => run(a, b, "forward"));
  assert.deepEqual(f.map((r) => r.units), [5, 2, 9, 6]);
  assert.deepEqual(f.map((r) => r.sends), [2, 1, 2, 2]);
  const g = CUTS.map(([a, b]) => run(a, b, "backward"));
  assert.deepEqual(g.map((r) => r.units), [6, 2, 9, 5]);
  assert.deepEqual(g.map((r) => r.sends), [2, 1, 2, 2]);
  assert.deepEqual(f.map((r, i) => r.units + g[i].units), [11, 4, 18, 11]);
});

/** Two GPUs in a ring, half a matrix a message. Returns what each ends with and how many numbers each sent. */
function ring(op: string, parts: Matrix[]): { parts: Matrix[]; sent: number } {
  const n = parts[0][0].length;
  let sent = 0;
  let held = parts.map((p) => p.map((r) => [...r]));
  if (op !== "AllGather") {
    // Each sends the half that the other will own, and adds what arrives to its own half.
    held = [0, 1].map((me) => held[me].map((r, k) => r.slice((me * n) / 2, ((me + 1) * n) / 2).map((v, j) => v + held[1 - me][k][(me * n) / 2 + j])));
    sent += (TOKENS * n) / 2;
  }
  if (op !== "ReduceScatter") {
    const mine = held.map((p) => p.map((r) => [...r]));
    held = [0, 1].map(() => mine[0].map((r, k) => [...r, ...mine[1][k]]));
    sent += TOKENS * mine[0][0].length;
  }
  return { parts: held, sent };
}

test("each message, done by a ring that moves numbers one half at a time", () => {
  const unit = (TOKENS * WIDTH) / GPUS;
  let seen = 0;
  for (const [a, b] of CUTS)
    for (const pass of ["forward", "backward"] as const) {
      const r = run(a, b, pass);
      r.messages.forEach((m, k) => {
        if (!m.op) return assert.equal(m.units, 0);
        seen++;
        const [from, to] = pass === "forward" ? [2 * k, 2 * k + 1] : [2 * k + 1, 2 * k];
        // Backwards, the slope of GeLU is applied before the message at Y, by what each GPU has of it.
        const U = map(unsplit(inputs()).U, slope);
        const here = (i: number) => (r.tiles[from].held === "slice" ? U.map((row) => row.slice(i * 8, i * 8 + 8)) : U);
        const parts = pass === "backward" && k === 1 ? r.tiles[from].parts.map((p, i) => times(p, here(i))) : r.tiles[from].parts;
        const got = ring(m.op, parts);
        assert.equal(got.sent, m.units * unit, `${a} ${b} ${pass} ${m.op}`);
        // The tile after GeLU has gone through it.
        const want = pass === "forward" && k === 1 ? got.parts.map((p) => map(p, gelu)) : got.parts;
        want.forEach((p, i) => assert.ok(far(p, r.tiles[to].parts[i]) < 1e-12));
      });
    }
  assert.equal(seen, 14);
});

test("GeLU of the parts of a sum isn't part of the sum's GeLU", () => {
  const u = run("rows", "rows", "forward").tiles[2];
  assert.ok(far(map(u.parts[0], gelu).map((r, i) => r.map((v, j) => v + gelu(u.parts[1][i][j]))), unsplit(inputs()).Y) > 0.1);
});

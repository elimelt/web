// Tests for the receptive-field stack. The path counts are checked against
// receptive-stack.fixture.json, written by
// content/ml/deep-learning/convolutional-neural-networks-receptive-stack/paths.py,
// which multiplies one dense matrix per layer in numpy (the input gradient of
// a linear all-ones network). Sizes and jumps are checked against the
// closed-form recurrence, recomputed here by hand, and against brute force.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./load.mjs";

const model = await load("components/receptive-stack/model.ts");
const { render } = await load("components/receptive-stack/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./receptive-stack.fixture.json", import.meta.url)));

test("2D path counts equal the numpy gradient of the all-ones network", () => {
  for (const c of fixture) {
    const stack = model.parseStack(c.stack);
    assert.equal(model.outputSize(stack, c.size), c.n_out, c.stack);
    for (const u of c.units) {
      const f = model.field(stack, u.ux, u.uy, c.size);
      for (let y = 0; y < c.size; y++)
        for (let x = 0; x < c.size; x++) assert.equal(f.cx[x] * f.cy[y], u.grad[y][x], `${c.stack} unit ${u.ux},${u.uy} pixel ${x},${y}`);
    }
  }
});

test("receptive field and jump follow the recurrence, and match the extent of the paths", () => {
  const known = [
    // The MNIST network in the note: conv1 5x5, pool 2/2, conv2 5x5.
    ["c5,p2/2,c5", [5, 6, 14], [1, 2, 2]],
    // VGG: three 3x3 convolutions cover 7x7.
    ["c3,c3,c3", [3, 5, 7], [1, 1, 1]],
    // Dilations 1, 2, 4 grow the field exponentially (Yu and Koltun).
    ["c3,c3d2,c3d4", [3, 7, 15], [1, 1, 1]],
  ];
  for (const [text, r, j] of known) {
    const rs = model.rows(model.parseStack(text));
    assert.deepEqual(rs.map((x) => x.r), r, text);
    assert.deepEqual(rs.map((x) => x.j), j, text);
  }
  const rand = mulberry(7);
  for (let trial = 0; trial < 300; trial++) {
    const stack = Array.from({ length: 1 + Math.floor(rand() * 4) }, () => ({
      kind: "conv",
      k: model.KERNELS[Math.floor(rand() * model.KERNELS.length)],
      s: model.STRIDES[Math.floor(rand() * 2)],
      d: model.DILATIONS[Math.floor(rand() * model.DILATIONS.length)],
    }));
    const rs = model.rows(stack, 200);
    const last = rs[rs.length - 1];
    if (last.n < 2) continue;
    const f0 = model.field(stack, 0, 0, 200);
    const f1 = model.field(stack, 1, 1, 200);
    assert.equal(f0.x1 - f0.x0 + 1, last.r, JSON.stringify(stack));
    assert.equal(f1.x0 - f0.x0, last.j, JSON.stringify(stack));
    // Output size by brute force: the last unit whose window fits.
    let n = 200;
    for (const l of stack) {
      let count = 0;
      while ((count) * l.s + l.d * (l.k - 1) < n) count++;
      n = count;
    }
    assert.equal(last.n, n);
    // Total paths = product of kernel areas.
    const prod = stack.reduce((p, l) => p * l.k * l.k, 1);
    assert.equal(f0.total, prod);
  }
});

test("dilation without care leaves holes; a final undilated layer fills them", () => {
  const grid = model.field(model.parseStack("c3d2,c3d2,c3d2"), 3, 3);
  assert.ok(grid.holes > 0);
  const filled = model.field(model.parseStack("c3d2,c3d2,c3d2,c3"), 3, 3);
  assert.equal(filled.holes, 0);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render({});
  assert.match(html, /^<figure class="receptive-stack"/);
  assert.match(html, /Unit \(8, 8\) sees a 10 × 10 window/);
  const controls = html.match(/<(select|button)\b[^>]*>/g);
  assert.ok(controls.length >= 15);
  for (const c of controls) assert.match(c, /disabled/, c);
  assert.equal((html.match(/receptive-stack-heat/g) || []).length, 100 + 2);
});

function mulberry(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

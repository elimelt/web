// paths.fixture.json is written by convolutional-neural-networks-receptive-stack/paths.py,
// which multiplies one dense matrix per layer in NumPy.
import assert from "node:assert/strict";
import { test } from "node:test";
import { KINDS, layers, OPENING, paths, reach, recurrence, type Layer } from "./model.ts";
import { readout, render, sizes } from "./render.ts";
import fixture from "./paths.fixture.json" with { type: "json" };

const parse = (text: string): Layer[] =>
  text.split(",").map((p) => {
    const m = /^([cp])(\d)(?:\/(\d))?(?:d(\d))?$/.exec(p)!;
    return { k: Number(m[2]), s: Number(m[3] ?? 1), d: Number(m[4] ?? 1) };
  });

test("path counts equal NumPy's, pixel by pixel", () => {
  for (const c of fixture)
    for (const u of c.units) {
      const cx = paths(parse(c.stack), u.ux);
      const cy = paths(parse(c.stack), u.uy);
      u.grad.forEach((row: number[], y: number) => row.forEach((v, x) => assert.equal((cx[x] ?? 0) * (cy[y] ?? 0), v, `${c.stack} ${x},${y}`)));
    }
});

test("the recurrence gives the extent of the paths, for every stack the figure offers", () => {
  const ids = Object.keys(KINDS);
  for (let n = 0; n < ids.length ** 4; n++) {
    const kinds = [0, 1, 2, 3].map((i) => ids[Math.floor(n / ids.length ** i) % ids.length]);
    const stack = layers(kinds);
    const last = recurrence(stack).at(-1);
    assert.equal(reach(stack).side, last?.r ?? 1);
    if (last) assert.equal(paths(stack, 1).findIndex(Boolean), last.j);
  }
});

test("the numbers in the text", () => {
  const seen = (kinds: string) => reach(layers(kinds.split(" ")));
  assert.deepEqual([seen("c3d2 c3d2 c3d2").side, seen("c3d2 c3d2 c3d2").reached], [13, 49]);
  assert.deepEqual([seen("c3 c3d2 c3d4").side, seen("c3 c3d2 c3d4").reached], [15, 225]);
  assert.deepEqual(recurrence(layers(["c5", "p2", "c5", "p2"])).map((s) => s.r), [5, 6, 14, 16]); // this network
  assert.equal(seen("c3 c3 c3").side, 7);
  assert.deepEqual(sizes(["c5", "p2", "c5", "none"]), ["5 × 5", "6 × 6", "14 × 14", ""]);
  assert.match(readout(OPENING), /spans 13 × 13 pixels and reads 49 of those 169/);
  assert.equal(readout(["none", "none", "none", "none"]), "One value reads 1 × 1 pixels.");
  assert.match(render(), /49 of those 169/);
});

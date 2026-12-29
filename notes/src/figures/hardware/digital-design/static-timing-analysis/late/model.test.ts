// late-edges.txt is what Icarus Verilog printed for the same circuit written
// in SystemVerilog (static-timing-analysis-experiments/late.sv).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BLOCKS, CHANGES, bounds, change, key, type Bit, type Inputs, type Wire } from "./model.ts";
import { readout, render, svg, type View } from "./render.ts";

const file = "content/hardware/digital-design/static-timing-analysis-experiments/late-edges.txt";
const lines = readFileSync(file, "utf8").trim().split("\n");
const state = (s: string): Inputs => ({ a: +s[0] as Bit, b: +s[1] as Bit, s: +s[2] as Bit });

test("every edge of every change equals the Verilog simulation", () => {
  assert.equal(lines.length, 112);
  for (const line of lines) {
    const [from, to, late, ...seen] = line.split(" ");
    const e = change(state(from), state(to), Number(late));
    const mine = BLOCKS.flatMap((b) => e[b.out].map((x) => `${b.out}@${x.t.toFixed(1)}=${x.v}`));
    assert.deepEqual(mine.sort(), seen.sort(), line);
  }
});

test("the numbers in the text", () => {
  const y = CHANGES.map((c) => change(c.from, c.to).y);
  const times = y.flat().map((e) => e.t);
  assert.equal(CHANGES.length, 56);
  assert.equal(y.filter((e) => e.length).length, 36);
  assert.equal(Math.max(...times), 5);
  assert.equal(Math.min(...times), 2);
  assert.deepEqual(bounds(), { latest: 8, earliest: 1 });
  // The change the text sets: a rises, s falls, b is 1 throughout.
  const go = (late: number) => change(state("011"), state("110"), late).y;
  assert.deepEqual(go(0), [{ t: 5, v: 1 }]);
  assert.deepEqual(go(3.5), [{ t: 8, v: 1 }]);
  assert.equal(bounds(3.5).latest, 8.5);
});

test("the bounds are the longest and shortest route, found by walking all of them", () => {
  const into = new Map(BLOCKS.map((b) => [b.out, b]));
  const walk = (w: Wire): number[] => {
    const b = into.get(w);
    return b ? b.ins.flatMap((i) => walk(i).map((t) => t + b.delay)) : [0];
  };
  assert.deepEqual([Math.max(...walk("y")), Math.min(...walk("y"))], [8, 1]);
});

test("every state draws and says something", () => {
  for (const c of CHANGES)
    for (const sLate of [0, 3.5]) {
      const view: View = { last: { ...c, sLate }, tried: new Set([key(c.from) + key(c.to)]), all: false };
      assert.doesNotMatch(svg(view, true) + readout(view), /NaN|undefined/);
    }
  assert.match(render(), /y followed 5 ns later/);
});

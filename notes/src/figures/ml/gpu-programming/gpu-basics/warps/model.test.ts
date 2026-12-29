import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LATENCY, MEASURE, simulate, turn, warpsNeeded, type Loop, type Rule } from "./model.ts";
import { PROGRAMS } from "./programs.ts";
import reference from "./reference.json" with { type: "json" };

const LOOPS = ["add", "add_v4", "poly"] as const;
const parsed = JSON.parse(readFileSync(new URL("../../../../../../content/ml/gpu-programming/gpu-basics-experiments/programs.json", import.meta.url), "utf8"));
const RULE: Record<string, Rule> = { gto: "stay", lrr: "turns" };
const share = (loop: Loop, W: number, rule: Rule = "stay") => simulate(loop, W, LATENCY, rule).issued / MEASURE;

test("the loops are the ones parsed from the machine code", () => {
  for (const k of LOOPS) assert.deepEqual(PROGRAMS[k], parsed[k].map(({ pc, sass, ...i }: Record<string, unknown>) => i), k);
});

test("matches sim.py, an independent implementation, cycle for cycle", () => {
  assert.equal(reference.length, 42);
  for (const f of reference) {
    const run = simulate(f.kernel as Loop, f.W, f.L, RULE[f.policy], { warm: 3000, measure: 6000 });
    const where = `${f.kernel} ${f.policy} W=${f.W} L=${f.L}`;
    assert.deepEqual([run.issued, run.emptyMem, run.emptyAlu], [f.issued, f.emptyMem, f.emptyAlu], where);
    assert.ok(Math.abs(run.busy - f.busy) < 1e-5, where);
  }
});

test("one warp's turn equals the critical path worked out by hand", () => {
  for (const L of [656, 984]) {
    assert.equal(turn("add", L).cycles, L + 11);
    assert.equal(turn("add_v4", L).cycles, L + 19);
    assert.equal(turn("poly", L).cycles, L + 518);
  }
  assert.deepEqual(turn("add").issues, [0, 1, 4, 5, 6, 7, 11, 661, 665, 666]);
});

test("never beats min(1, W n/T1, n beta/D) by more than the window's edges", () => {
  for (const k of LOOPS)
    for (const rule of ["stay", "turns"] as const)
      for (let W = 1; W <= 16; W++) {
        const b = warpsNeeded(k);
        assert.ok(share(k, W, rule) <= Math.min(1, W / b.scheduler, b.cap) + 0.001 + b.n / MEASURE, `${k} ${W}`);
      }
});

test("what the note says", () => {
  const pipe = (k: Loop, W: number) => simulate(k, W, LATENCY, "stay").busy / MEASURE;
  assert.deepEqual([1, 5, 6, 7].map((W) => Math.round(pipe("add", W) * 100)), [18, 90, 100, 100]);
  assert.equal(Math.round(share("add", 6) * 100), 8);
  assert.deepEqual([1, 2].map((W) => Math.round(pipe("add_v4", W) * 100)), [71, 100]);
  assert.deepEqual([4, 9, 14].map((W) => Math.round(share("poly", W) * 100)), [45, 95, 100]);
  assert.deepEqual([9, 16].map((W) => Math.round(share("poly", W, "turns") * 100)), [67, 99]);
  const row = (k: Loop) => { const b = warpsNeeded(k); return [b.n, b.bytes, b.cycles, +b.scheduler.toFixed(1), +b.memory.toFixed(1)]; };
  assert.deepEqual(row("add"), [10, 384, 667, 66.7, 5.6]);
  assert.deepEqual(row("add_v4"), [13, 1536, 675, 51.9, 1.4]);
  assert.deepEqual(row("poly"), [135, 256, 1174, 8.7, 14.7]);
});

test("the rule drawn as 'prefer the oldest' lets four warps run ahead", () => {
  const len = 3000;
  const { trace } = simulate("poly", 9, LATENCY, "stay", { trace: { from: 5000, len } });
  // Among cycles with an issue, the share that goes to the four busiest warps over a stretch of 400.
  const from = [...Array(len - 400).keys()].map((a) => {
    const n = Array.from({ length: 9 }, (_, w) => trace!.subarray(w * len + a, w * len + a + 400).filter((v) => v === 2).length).sort((x, y) => y - x);
    return n.slice(0, 4).reduce((s, v) => s + v, 0) / n.reduce((s, v) => s + v, 0);
  });
  assert.ok(Math.max(...from) > 0.95);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BATCHES, DATA, FORWARD_ENDS, MiB, TOP, UPDATE_STARTS, curve, marks, peak, type Kind } from "./model.ts";

const KINDS: Kind[] = ["loop", "foreach", "fused"];
const dir = new URL("../../../../../../../content/ml/training-systems/distributed/memory-of-a-training-step/", import.meta.url);

test("the drawn curve reaches the recorded peak, and stays under the top of the scale", () => {
  for (const kind of KINDS)
    for (const batch of BATCHES) {
      const p = peak({ batch, kind });
      const highest = Math.max(...curve({ batch, kind }).map((c) => c.live.reduce((a, n) => a + n)));
      assert.ok(Math.abs(highest * 1024 - p.total) < 4096, `${kind} ${batch}`);
      assert.equal(p.groups.reduce((a, n) => a + n), p.total);
      assert.ok(p.total / MiB < TOP);
    }
});

test("the peak is the larger of the two sides of the note's formula", () => {
  // Bytes from sizes alone: weights, Adam's moments, gradients, and the update's temporaries.
  const P = 4 * DATA.params;
  const c = DATA.config;
  const update = { loop: 2 * 4 * c.V * c.h, foreach: P, fused: 0 };
  for (const kind of KINDS)
    for (const [i, batch] of BATCHES.entries()) {
      const saved = DATA.batches[i].act_formula + DATA.batches[i].end_forward.wcopy;
      const left = saved + 2 * 4 * batch * DATA.seq * c.V;
      const total = 3 * P + Math.max(left, P + update[kind]);
      assert.ok(Math.abs(total - peak({ batch, kind }).total) < 0.6 * MiB, `${kind} ${batch}`);
    }
});

test("halving a batch of 4 moves nothing, and the peak jumps to the backward pass at 8", () => {
  const [update, ...backward] = marks("loop", BATCHES);
  assert.deepEqual(update.map((p) => p.batch), [1, 2, 4, 6]);
  assert.ok(update.every((p) => p.phase === "optimizer" && p.x > UPDATE_STARTS));
  assert.deepEqual(backward.map(([p]) => p.batch), [8, 12, 16, 24]);
  assert.ok(backward.every(([p]) => p.phase === "backward" && p.x >= FORWARD_ENDS && p.x < 0.3));
});

test("two sizes agree with the December recording of the same model", () => {
  const old = JSON.parse(readFileSync(new URL("timeline-results.json", dir), "utf8"));
  // 256 tokens as one sequence then, as four now: only the rotary tables and the token ids differ.
  assert.ok(Math.abs(old["short/none"].peak - peak({ batch: 4, kind: "loop" }).total) < 0.1 * MiB);
  assert.ok(Math.abs(old["short/none/adam-foreach"].peak - peak({ batch: 4, kind: "foreach" }).total) < 0.1 * MiB);
});

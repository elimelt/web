import assert from "node:assert/strict";
import { test } from "node:test";
import { DATA, EVEN, INPUT, LAYER, LAYERS, MiB, fullest, lowest, move, placements, runs } from "./model.ts";

/** Plays the step layer by layer and returns the most bytes ever held. */
function play(cuts: number[]): number {
  let held = 0;
  let most = 0;
  const add = (n: number) => (most = Math.max(most, (held += n)));
  const last = cuts.at(-1)!;
  const starts = [0, ...cuts.slice(0, -1)];
  for (let l = 0; l < LAYERS; l++) add(l >= last ? LAYER : starts.includes(l) ? INPUT : 0);
  for (let l = LAYERS; l-- > last; ) held -= LAYER;
  for (let j = cuts.length; j--; ) {
    for (let l = starts[j]; l < cuts[j]; l++) add(LAYER);
    held -= (cuts[j] - starts[j]) * LAYER + INPUT;
  }
  assert.equal(held, 0);
  return most;
}

test("the columns agree with playing the step, for all 1,820 placements of four cuts", () => {
  let n = 0;
  for (const cuts of placements(4)) {
    n++;
    assert.equal(fullest(cuts).bytes, play(cuts));
  }
  assert.equal(n, 1820);
});

test("the recordings are the rule plus the loss head: 7.14 MiB on a rebuilt run, 14.15 on a kept one", () => {
  for (const { runs: r, peak } of DATA.rows) {
    if (r.length === 1) continue;
    const cuts = r.slice(0, -1).map((_, i) => r.slice(0, i + 1).reduce((a, b) => a + b));
    const want = Math.max(...runs(cuts).map((q) => q.bytes / MiB + (q.rebuilt ? 7.14 : 14.15)));
    assert.ok(Math.abs(peak / MiB - want) < 0.02, `${r}: ${peak / MiB}, not ${want}`);
  }
});

test("even cuts are not the lowest, and one placement is", () => {
  assert.deepEqual(lowest(4), [4, 7, 10, 13]);
  const best = fullest([4, 7, 10, 13]).bytes;
  assert.equal([...placements(4)].filter((c) => fullest(c).bytes === best).length, 1);
  assert.equal((fullest(EVEN).bytes / MiB).toFixed(1), "86.2");
  assert.equal((best / MiB).toFixed(1), "83.2");
});

test("cuts keep their order", () => {
  assert.deepEqual(move(EVEN, 1, 99), [4, 11, 12, 16]);
  assert.deepEqual(move(EVEN, 0, -5), [1, 8, 12, 16]);
  assert.deepEqual(move([4, 8, 12, 14], 3, 99), [4, 8, 12, 16]);
  assert.equal(runs([1, 2, 3, 4]).at(-1)!.layers, 12);
});

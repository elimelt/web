import assert from "node:assert/strict";
import { test } from "node:test";
import { SETUP, play, share } from "./model.ts";
import { recorded, schedules } from "./recorded.ts";
import { MAX, SLOT, SLOTS, drawing, parse, press, verdict } from "./render.ts";

test("every schedule the board allows was recorded under both designs", () => {
  const all: number[][] = [[0]];
  for (let a = 0; a < SLOTS; a++) {
    all.push([0, a * SLOT]);
    for (let b = a + 1; b < SLOTS; b++) all.push([0, a * SLOT, b * SLOT]);
  }
  for (const r of all) for (const w of ["lists", "gens"] as const) assert.equal(recorded(w, r).length, SETUP.scan / SETUP.step + 1);
});

test("the two lists here keep what Linux 7.4 kept, within 3 points at every look of every schedule", () => {
  let worst = 0;
  for (const reads of schedules("lists")) {
    const { looks } = play(reads);
    recorded("lists", reads).forEach((v, i) => (worst = Math.max(worst, Math.abs(v - share(looks[i].cached)))));
  }
  assert.ok(worst <= 0.03, `off by ${worst}`);
});

test("with one refresh right after two reads, the lists lose what this machine lost", () => {
  // hot file of 64 MB, limit 128 MB, a look every 32 MB: sizes-and-limits.sh, in results/summary.txt
  const { looks } = play([0, 0], [0], { hot: 64, limit: 128, scan: 256, step: 32 });
  assert.deepEqual(looks.map((l) => Math.round(100 * share(l.cached))), [100, 100, 100, 100, 95, 70, 45, 23, 3]);
});

test("memory never holds more than the group may", () => {
  for (const reads of [[0], [0, 80], [0, 0, 240]])
    for (const l of play(reads).looks) {
      const mb = l.order.reduce((a, r) => a + r.mb, 0);
      assert.ok(mb <= SETUP.limit - 2);
      assert.ok(Math.abs(mb - l.active - l.inactive) < 1e-6);
    }
});

test("a later read finds the whole file or fetches the whole file (1 MB is readahead past its end)", () => {
  for (const reads of schedules("lists")) for (const mb of play(reads).missed.slice(1)) assert.ok(mb <= 1 || mb >= SETUP.hot, `${reads}: ${mb}`);
  assert.match(verdict([0, 80]), /second read fetched the whole file/);
});

test("placing reads", () => {
  assert.deepEqual(press([], 64), [64]);
  assert.deepEqual(press([64], 64), []);
  assert.deepEqual(press([64, 80], 96), [64, 96]);
  assert.deepEqual(parse("80,0,64"), [0, 64, 80]);
  assert.equal(parse("0,1,2,16,32,48").length, MAX);
  assert.match(verdict([0, 0]), /All of the hot file/);
  assert.match(verdict([0]), /None of the hot file/);
  assert.ok(!drawing([0, 0, 240]).includes("NaN"));
});

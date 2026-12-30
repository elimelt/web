import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { TICKS, steady } from "./model.ts";
import { STEPS, WINDOW, ratio } from "./render.ts";
import runs from "./runs.json" with { type: "json" };

const lab = fileURLToPath(new URL("../../../../../../../content/systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling-experiments/", import.meta.url));
const read = (name: string) => readFileSync(lab + name, "utf8");

test("the ratio agrees with turns.py at every shift and step length", () => {
  const { turns } = JSON.parse(read("turns.json")) as { turns: [number, number, number][] };
  assert.equal(turns.length, 123);
  for (const [ms, shift, expected] of turns) {
    const mine = steady(Math.round(ms * TICKS), Math.round(shift * TICKS), WINDOW).ratio;
    assert.ok(Math.abs(mine - expected) / expected < 0.01, `step ${ms}, shift ${shift}: ${mine}, not ${expected}`);
  }
});

test("the text beside the figure", () => {
  assert.equal(ratio("1ms", 0), 1);
  assert.equal(ratio("1ms", TICKS), 1); // a millisecond off costs nothing
  assert.ok(Math.abs(ratio("1ms", 4 * TICKS) - 2) < 0.01);
  for (let s = 0; s <= 160; s += 4) assert.ok(ratio("10ms", s) < 1.01, `${s}`);
  // Steps of 1 ms: three values only, and four of the five pinned runs lie between the upper two.
  const values = new Set(Array.from({ length: 41 }, (_, i) => ratio("1ms", 4 * i).toFixed(1)));
  assert.deepEqual([...values].sort(), ["1.0", "1.3", "2.0"]);
  assert.ok(Math.abs(ratio("1ms", 1.6 * TICKS) - 4 / 3) < 0.01);
  assert.equal(runs["1ms"].pinned.filter((r) => r >= 1.45 && r <= 1.6).length, 4);
  const ruined = Array.from({ length: 160 }, (_, s) => ratio("1ms", s) > 1.95).filter(Boolean).length;
  assert.ok(Math.abs(ruined - 80) <= 1, `${ruined} of 160 shifts double the time`);
  assert.ok(Math.abs(steady(2, 80, WINDOW).ratio - 20) < 0.1); // steps of 0.1 ms
});

test("blocks fill both lanes without gaps, and steps are whole", () => {
  for (const step of Object.values(STEPS)) for (const shift of [0, 12, 40, 80, 156]) {
    const { blocks } = steady(step, shift, WINDOW);
    for (const cpu of [0, 1]) {
      let t = 0;
      for (const b of blocks.filter((b) => b.cpu === cpu)) {
        assert.equal(b.from, t);
        t = b.to;
      }
      assert.equal(t, WINDOW);
    }
  }
});

test("the dots are the recorded runs", () => {
  for (const name of ["1ms", "10ms"] as const) {
    const wall = new Map<string, number[]>();
    for (const line of read(`raw/bsp-${name}.txt`).split("\n")) {
      const [how, barrier, , , rest] = line.split(" ");
      if (!rest?.startsWith("wall=")) continue;
      const key = `${how} ${barrier}`;
      wall.set(key, [...(wall.get(key) ?? []), Number(rest.slice(5))]);
    }
    const alone = wall.get("alone block")!.sort((a, b) => a - b)[2];
    for (const [mine, theirs] of [["pinned", "pinned"], ["free", "unpinned"]] as const) {
      const all = wall.get(`${theirs} spin`)!;
      const slower = runs[name][mine].map((_, i) => Math.max(all[2 * i], all[2 * i + 1]) / (2 * alone));
      slower.forEach((r, i) => assert.ok(Math.abs(r - runs[name][mine][i]) < 0.001));
    }
  }
});

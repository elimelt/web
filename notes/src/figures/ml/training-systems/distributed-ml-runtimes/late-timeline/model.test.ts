import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BOUNDS, WINDOW, mostLate, named, picture, simulate, steps } from "./model.ts";

// Written by sim_ref.py --fixtures, which also replays the measured runs.
const cases = JSON.parse(readFileSync(new URL("./reference.json", import.meta.url), "utf8"));

test("agrees with the Python model gradient by gradient", () => {
  for (const c of cases) {
    const bound = c.bound ?? Infinity;
    const got = simulate(c.n, bound, c.aggregate, c.total, (w, i) => c.durations[w][i]);
    assert.deepEqual(got.map((g) => g.late), c.delays);
    assert.ok(Math.abs(got[got.length - 1].end - c.wall_ms) < 1e-3);
    assert.deepEqual(c.per_worker, c.per_worker.map((_: number, w: number) => got.filter((g) => g.worker === w).length));
  }
});

test("no gradient is later than the bound allows, and some come close", () => {
  for (const n of [2, 4, 7])
    for (const bound of [0, 1, 2, 3]) {
      let worst = 0;
      for (let seed = 1; seed < 40; seed++) {
        let x = seed;
        const rand = () => (x = (x * 48271) % 2147483647) / 2147483647;
        const table = Array.from({ length: n }, () => Array.from({ length: 200 }, () => (rand() < 0.15 ? 8 : 1) * (0.5 + rand())));
        const run = simulate(n, bound, false, 150, (w, i) => table[w][i]);
        worst = Math.max(worst, ...run.map((g) => g.late));
      }
      assert.ok(worst <= mostLate(bound, n), `${worst} > ${mostLate(bound, n)}`);
      if (n === 4 && bound === 1) assert.equal(worst, 9);
    }
});

test("a worker never starts further ahead than the bound", () => {
  const table = steps(4, 200);
  for (const bound of BOUNDS) {
    const run = simulate(4, bound, bound === 0, 200, (w, i) => table[w][i] * (w === 3 ? 2 : 1));
    for (const g of run) {
      const sent = [0, 1, 2, 3].map((w) => run.filter((x) => x.worker === w && x.end <= g.start).length);
      assert.ok(g.step - Math.min(...sent) <= bound);
    }
  }
});

test("what the text says about the figure's states", () => {
  const at = (s: string) => picture(named(s));
  assert.deepEqual([0, 1, 3, "none"].map((b) => at(`slow ${b}`).arrived), [28, 31, 37, 49]);
  assert.deepEqual([0, 1, 3, "none"].map((b) => at(`stall ${b}`).arrived), [44, 47, 53, 54]);
  assert.equal(at("stall 0").latest, 0);
  assert.equal(at("stall 3").latest, 9);
  // With a bound of 3 the fast workers first wait after six or seven steps.
  const first = Math.min(...at("slow 3").waits.filter((w) => w.to - w.from > 0.3).map((w) => w.from));
  assert.ok(first > 6 && first < 7.5, `${first}`);
  // Worker 4 supplies 7 of 49 gradients with no bound.
  assert.equal(at("slow none").shown.filter((g) => g.worker === 3 && g.end <= WINDOW).length, 7);
});

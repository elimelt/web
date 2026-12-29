import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOCKS, CONTROLLER, LINK, PLACES, type Reads, THREADS, WANT, flow, nodeOf, ownerOf } from "./model.ts";

const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ${b}`);

test("the three placements, worked out by hand", () => {
  // Node 1's four threads share the 30 of the link; node 0's get what is left of 80.
  const one = flow(PLACES.one, "own");
  near(one.speed[7], 30 / 4);
  near(one.speed[0], 50 / 4);
  near(one.total, 80);
  near(flow(PLACES.own, "own").total, THREADS * WANT);
  near(flow(PLACES.own, "own").remote, 0);
  // Half of each thread's misses are remote: 1 / (0.5 + 0.5 * (0.5 + 0.5 * 1.8)).
  near(flow(PLACES.turns, "own").total, 120 / 1.2);
  near(flow(PLACES.turns, "own").remote, 0.5);
  near(flow(PLACES.own, "all").remote, 0.5);
  near(flow(PLACES.one, "all").total, 80);
});

test("tiny steps, each to the slowest thread that can still speed up, end in the same place", () => {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let trial = 0; trial < 60; trial++) {
    const p = rand();
    const home = Array.from({ length: BLOCKS }, () => (rand() < p ? 1 : 0));
    const reads: Reads = trial % 2 ? "own" : "all";
    const got = flow(home, reads);
    const v = Array(THREADS).fill(0);
    const step = 0.005;
    const fits = () => {
      const m = [0, 0], l = [0, 0];
      v.forEach((x, i) => {
        const mine = home.filter((_, b) => reads === "all" || ownerOf(b) === i);
        for (const n of mine) {
          m[n] += x / mine.length;
          if (n !== nodeOf(i)) l[nodeOf(i)] += x / mine.length;
        }
      });
      return Math.max(...m) <= CONTROLLER && Math.max(...l) <= LINK;
    };
    const live = new Set(v.keys());
    while (live.size) {
      const i = [...live].reduce((a, b) => (v[b] < v[a] ? b : a));
      v[i] += step;
      const mine = home.filter((_, b) => reads === "all" || ownerOf(b) === i);
      const far = mine.filter((n) => n !== nodeOf(i)).length / mine.length;
      if (v[i] * (0.5 + 0.5 * (1 - far + 1.8 * far)) > WANT || !fits()) {
        v[i] -= step;
        live.delete(i);
      }
    }
    v.forEach((x, i) => near(x, got.speed[i], 0.05));
  }
});

test("spreading wins only when the threads want more than a controller or the link carries", () => {
  const at = (want: number) => [flow(PLACES.one, "all", want).total, flow(PLACES.turns, "all", want).total];
  near(at(10)[0], 40 + 40 / 1.4);
  near(at(10)[1], 80 / 1.2);
  // One node: four threads of w and four of 7.5, held by the link. Spread: eight of w / 1.2.
  near(at(11.25)[0], at(11.25)[1]);
  for (const w of [5, 8, 11]) assert.ok(at(w)[0] > at(w)[1]);
  for (const w of [12, 15, 20]) assert.ok(at(w)[0] < at(w)[1]);
});

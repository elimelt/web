import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mva, network } from "../limits/model.ts";
import { CPU, FROM, IO, MAX, PICKS, SHOWN, THINK, pile, simulate, type Pick } from "./model.ts";

const picks = Object.keys(PICKS) as Pick[];

test("the simulated averages agree with exact mean-value analysis", () => {
  for (const workers of [2, 4]) {
    const exact = mva(network({ cpu: CPU, io: IO, ioWorkers: workers, think: THINK, net: 0 }), MAX);
    for (let n = 1; n <= MAX; n++) {
      const { server } = simulate(n, workers).measured;
      const e = exact[n - 1];
      assert.ok(Math.abs(server.rate / (e.x * 1000) - 1) < 0.02, `rate at ${n}, ${workers}: ${server.rate} ${e.x * 1000}`);
      assert.ok(Math.abs(server.time / e.r - 1) < 0.03, `time at ${n}, ${workers}: ${server.time} ${e.r}`);
    }
  }
});

test("count = rate x time inside every boundary", () => {
  for (const workers of [2, 4])
    for (let n = 1; n <= MAX; n++) {
      const { measured } = simulate(n, workers);
      for (const p of picks) assert.ok(Math.abs((measured[p].rate * measured[p].time) / 1000 / measured[p].count - 1) < 0.002, `${n} ${workers} ${p}`);
    }
});

test("no pile passes its limit, and the pile of everything is flat", () => {
  for (const workers of [2, 4])
    for (let n = 1; n <= MAX; n++) {
      const { pieces } = simulate(n, workers, 2000);
      const heights = (p: Pick) => pile(pieces, p).map((s) => s.heights.reduce((a, h) => a + h.n, 0));
      assert.ok(Math.max(...heights("workers")) <= workers);
      assert.ok(Math.max(...heights("cpu")) <= 1);
      assert.deepEqual([...new Set(heights("all"))], [n]);
      // The pile has the area of the pieces it is made of.
      for (const p of picks) {
        const area = pile(pieces, p).reduce((a, s) => a + (s.to - s.from) * s.heights.reduce((b, h) => b + h.n, 0), 0);
        const rows = pieces.filter((q) => PICKS[p].includes(q.kind)).reduce((a, q) => a + Math.min(q.to, FROM + SHOWN) - Math.max(q.from, FROM), 0);
        assert.ok(Math.abs(area - rows) < 1e-6);
      }
    }
});

test("means are the ones measured on the server", () => {
  const { configs } = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/scheduling/0-foundations/littles-law-lab/results.json", import.meta.url), "utf8"));
  const d = configs.m2.demands_ms;
  assert.deepEqual([CPU, IO, THINK], [d.cpu, d.io, d.think].map((v: number) => Number(v.toFixed(2))));
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SERVER } from "./measured.ts";
import { MEASURED, alone, cap, cpuCap, ioCap, knee, leastR, mostX, mva, network } from "./model.ts";

const lab = new URL("../../../../../../../content/systems/scheduling/0-foundations/littles-law-lab/", import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, lab), "utf8"));
const round = (v: number, d: number): number => Number(v.toFixed(d));

test("MVA agrees with a Markov chain solved directly", () => {
  for (const c of read("ctmc_reference.json")) {
    const p = mva(network({ cpu: c.dcpu, io: c.dio, ioWorkers: c.m, think: c.Z, net: c.d0 }), c.N)[c.N - 1];
    assert.ok(Math.abs(p.x - c.X_per_ms) < 1e-10 && Math.abs(p.r - c.R_ms) < 1e-7, JSON.stringify(c));
  }
});

test("no computed point passes a limit", () => {
  for (const ioWorkers of [1, 2, 3, 4])
    for (const cpu of [1.14, 2.14, 4])
      for (const io of [2, 5.14, 8]) {
        const s = { ...MEASURED, ioWorkers, cpu, io };
        for (const p of mva(network(s), 24)) assert.ok(p.x <= mostX(s, p.n) + 1e-12 && p.r >= leastR(s, p.n) - 1e-9);
        assert.ok(Math.abs(knee(s) / (alone(s) + s.think) - cap(s)) < 1e-12);
      }
});

test("the dots and the settings are the recorded ones", () => {
  const { configs } = read("results.json");
  for (const w of [2, 4]) {
    const rows = configs[`m${w}`].closed.map((p: Record<string, { median: number; min: number; max: number }> & { n: number }) => [
      p.n, round(p.X.median, 1), round(p.X.min, 1), round(p.X.max, 1), round(p.R_ms.median, 2), round(p.R_ms.min, 2), round(p.R_ms.max, 2),
    ]);
    assert.deepEqual(SERVER[w], rows);
  }
  const d = configs.m2.demands_ms;
  assert.deepEqual([MEASURED.cpu, MEASURED.io, MEASURED.net, MEASURED.think], [d.cpu, d.io, d.net_delay, d.think].map((v) => round(v, 2)));
});

test("the text's numbers", () => {
  const four = { ...MEASURED, ioWorkers: 4 };
  assert.equal(Math.round(ioCap(MEASURED) * 1000), 389);
  assert.equal(Math.round(cpuCap(MEASURED) * 1000), 467);
  assert.equal(Math.round(ioCap(four) * 1000), 778);
  assert.equal(round(knee(MEASURED), 1), 7);
  const at = (s: typeof four, n: number) => round(mva(network(s), n)[n - 1].r, 1);
  assert.deepEqual([at(four, 3), at({ ...four, cpu: 1.14 }, 3), at({ ...four, io: 4.14 }, 3)], [8, 6.6, 7]);
  assert.deepEqual([at(four, 24), at({ ...four, cpu: 1.14 }, 24), at({ ...four, io: 4.14 }, 24), at({ ...four, io: 2.57 }, 24)], [40.8, 21.2, 40.8, 40.8]);
  // Computed against measured, both pools, every number of clients.
  for (const s of [MEASURED, four]) {
    const model = mva(network(s), 24);
    for (const [n, x, , , r] of SERVER[s.ioWorkers]) {
      assert.ok(Math.abs(x / (model[n - 1].x * 1000) - 1) < 0.03);
      assert.ok(Math.abs(r / model[n - 1].r - 1) < 0.06);
    }
  }
});

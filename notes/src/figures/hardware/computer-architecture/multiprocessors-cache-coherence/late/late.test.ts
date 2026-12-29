import assert from "node:assert/strict";
import { test } from "node:test";
import checked from "../../../../../../content/hardware/computer-architecture/multiprocessors-cache-coherence-experiments/protocol-check.json" with { type: "json" };
import { SLOWEST, play } from "./model.ts";
import { OPENING } from "./render.ts";

const two = checked["two variables"] as Record<string, { "results one memory can't give": unknown[]; how: string[] }>;

test("the opening run is the one the exhaustive search finds, event by event", () => {
  const r = play(OPENING.travel, OPENING.waits);
  const order = ([
    ["core 0 writes data", r.writesData],
    ["core 0 writes flag", r.writesFlag],
    ["core 1 reads flag = 1", r.readsFlag],
    ["core 1 reads data = 0 from its own copy", r.loadsData],
    ["core 1 drops its copy of data", r.lands],
  ] as [string, number][]).sort((a, b) => a[1] - b[1]).map((e) => e[0]);
  const how = two["message passing, does not wait, copies in both"].how;
  assert.equal(r.got, 0);
  assert.deepEqual(how.filter((s) => order.includes(s)), order);
});

test("with the wait no travel time gives the old value, and the search agrees", () => {
  for (let d = 1; d <= SLOWEST; d++) assert.equal(play(d, true).got, 1);
  assert.deepEqual(two["message passing, waits, copies in both"]["results one memory can't give"], []);
});

test("without it, both results occur", () => {
  const got = new Set(Array.from({ length: SLOWEST }, (_, i) => play(i + 1, false).got));
  assert.equal(got.size, 2);
});

test("numbers in the text", () => {
  const one = checked["one variable"];
  for (const m of ["waits", "does not wait"] as const) assert.deepEqual([one[m].programs, one[m]["programs with results one memory can't give"]], [261, 0]);
  assert.equal(one["does not wait"]["one writer at a time"], false);
});

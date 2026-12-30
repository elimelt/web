import test from "node:test";
import assert from "node:assert/strict";
import { CAP, fits, free, MACHINES, place, TASKS, totalFree, type Places } from "./model.ts";
import { readout, svgFor } from "./render.ts";

/** Reference: load of each machine, added up from scratch. */
const load = (places: Places) =>
  Array.from({ length: MACHINES }, (_, m) => TASKS.filter((_, i) => places[i] === m).reduce((s, t) => [s[0] + t.size[0], s[1] + t.size[1]], [0, 0]));

test("every simple rule leaves tasks waiting that the total room could hold", () => {
  for (const pick of ["first", "fullest", "emptiest", "even"] as const) {
    const places = place(pick);
    const waiting = TASKS.filter((_, i) => places[i] < 0);
    assert.ok(waiting.length >= 1, pick);
    assert.ok(fits(waiting[0].size, totalFree(places)));
    for (const [c, m] of load(places)) assert.ok(c <= CAP[0] && m <= CAP[1]);
    for (let m = 0; m < MACHINES; m++) for (const t of waiting) assert.ok(!fits(t.size, free(places, m)));
  }
});

test("fullest and even end where first fit does", () => {
  assert.deepEqual(place("fullest"), place("first"));
  assert.deepEqual(place("even"), place("first"));
});

test("emptiest and even added up run all seven without a move", () => {
  assert.deepEqual(place("both"), [0, 1, 2, 2, 1, 0, 0]);
  assert.deepEqual(place("emptiest"), [0, 1, 2, 0, 2, -1, 1]);
});

test("first fit: the last task waits beside 9 free CPUs, and moving one task lets it in", () => {
  const places = place("first");
  assert.deepEqual(places, [0, 0, 1, 1, 2, 2, -1]);
  assert.deepEqual(totalFree(places), [9, 5]);
  const cures: string[] = [];
  TASKS.forEach((t, i) => {
    if (places[i] < 0) return;
    for (let m = 0; m < MACHINES; m++) {
      const lifted = places.with(i, -1);
      if (m === places[i] || !fits(t.size, free(lifted, m))) continue;
      const moved = lifted.with(i, m);
      for (let k = 0; k < MACHINES; k++) if (fits(TASKS[6].size, free(moved, k))) cures.push(`${i}>${m}`);
    }
  });
  // The first task, to either other machine, and nothing else.
  assert.deepEqual(cures, ["0>1", "0>2"]);
  assert.deepEqual(free([1, 0, 1, 1, 2, 2, 0], 1), [0, 0]);
});

test("drawing: a square per machine, a button per task, and an empty state", () => {
  assert.equal((svgFor(place("first"), 6).match(/data-task=/g) ?? []).length, 7);
  assert.match(readout(place("first")), /9 CPUs/);
  assert.match(readout([1, 0, 1, 1, 2, 2, 0]), /All seven/);
  svgFor(TASKS.map(() => -1), -1);
});

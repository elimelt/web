import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ENTRY, guesses, schedule, total, type Fix, type Lookup } from "./model.ts";
import { MEASURED, say } from "./render.ts";

const FIXES: Fix[] = ["none", "mask", "fence"];

/** The same rules, played tick by tick on a list of steps instead of worked out. */
function ticks(fix: Fix, linked: boolean, count: number): Lookup[] {
  const TRIP = 100;
  const READ = Math.round(ENTRY * TRIP);
  type Step = { needs: number[]; long: number; start: number; end: number };
  const steps: Step[] = [];
  // Step 3k is the size, 3k + 1 the fence, 3k + 2 the entry.
  for (let k = 0; k < count; k++) {
    const b = 3 * k;
    const before = (j: number) => (k > 0 ? [j] : []);
    steps.push({ needs: [...before(b - 2), ...(linked ? before(b - 1) : [])], long: TRIP, start: -1, end: -1 });
    steps.push({ needs: fix === "fence" ? [b, ...before(b - 1)] : [], long: 0, start: -1, end: -1 });
    steps.push({ needs: [b + 1, ...before(b - 1), ...(fix === "mask" ? [b] : [])], long: READ, start: -1, end: -1 });
  }
  for (let now = 0; steps.some((s) => s.end < 0); now++) {
    let moved = true;
    while (moved) {
      moved = false;
      for (const s of steps) {
        if (s.start < 0 && s.needs.every((i) => steps[i].start >= 0 && steps[i].start + steps[i].long <= now)) {
          s.start = now;
          s.end = now + s.long;
          moved = true;
        }
      }
    }
  }
  return Array.from({ length: count }, (_, k) => {
    const [b, , e] = steps.slice(3 * k, 3 * k + 3);
    return { asked: b.start / TRIP, decided: b.end / TRIP, from: e.start / TRIP, to: e.end / TRIP, early: e.start < b.end };
  });
}

test("the schedule agrees with a tick by tick simulation", () => {
  for (const fix of FIXES)
    for (const linked of [false, true])
      for (const count of [1, 2, 4, 7]) {
        const a = schedule(fix, linked, count);
        const b = ticks(fix, linked, count);
        a.forEach((l, i) => {
          for (const k of ["asked", "decided", "from", "to"] as const) assert.ok(Math.abs(l[k] - b[i][k]) < 1e-9, `${fix} ${linked} ${i} ${k}`);
          assert.equal(l.early, b[i].early);
        });
      }
});

test("only a schedule without a fix reads an entry before its check", () => {
  for (const linked of [false, true]) {
    assert.equal(guesses(schedule("none", linked)), 4);
    assert.equal(guesses(schedule("mask", linked)), 0);
    assert.equal(guesses(schedule("fence", linked)), 0);
  }
});

test("where the model needs a trip for each lookup, the measurement does too", () => {
  for (const fix of FIXES)
    for (const linked of [false, true]) {
      const slow = total(schedule(fix, linked)) > 4;
      const ns = MEASURED[linked ? "chain" : "far"][fix];
      assert.equal(slow, ns > 150, `${fix} ${linked}: ${ns} ns`);
      assert.equal(!slow, ns < 25);
    }
});

test("the figures printed are the medians of the recorded runs", () => {
  const at = new URL("../../../../../../content/systems/security/speculative-execution-experiments/checks.jsonl", import.meta.url);
  const runs = readFileSync(at, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  for (const mode of ["near", "far", "chain"] as const)
    for (const [fix, key] of [["none", "guess"], ["mask", "mask"], ["fence", "fence"]] as const) {
      const all = runs.filter((r) => r.mode === mode).map((r) => r[key]).sort((a, b) => a - b);
      assert.equal(all.length, 5);
      assert.equal(MEASURED[mode][fix], all[2]);
    }
  assert.match(say("mask", false), /19 ns/);
});

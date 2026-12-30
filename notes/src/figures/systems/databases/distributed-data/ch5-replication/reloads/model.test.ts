import assert from "node:assert/strict";
import { test } from "node:test";
import { LAG, MACHINES, type Machine, THREAD, YOURS } from "../thread.ts";
import { OPENING, session } from "./model.ts";

const every = (n: number): Machine[][] => (n ? every(n - 1).flatMap((p) => MACHINES.map((m) => [...p, m])) : [[]]);

// The same session run the long way: a clock that ticks in hundredths of a
// second, machines that apply entries as their time comes, and pages kept as sets.
function byClock(picks: Machine[], carry: boolean) {
  const has: Record<Machine, Set<number>> = { leader: new Set(), near: new Set(), far: new Set() };
  const seen = new Set<number>([YOURS]);
  const plan = [10, 250, 500, 800];
  const out: { page: number[]; lost: number[]; at: number }[] = [];
  let free = 0;
  for (let t = -30000; out.length < picks.length; t++) {
    for (const m of MACHINES) THREAD.forEach((e, i) => Math.round((e.at + LAG[m]) * 100) === t && has[m].add(i + 1));
    const i = out.length;
    if (t < Math.max(plan[i], free)) continue;
    const page = has[picks[i]];
    // "At least as far as everything seen": the page must hold every entry up to the highest one.
    const need = Math.max(...seen);
    if (carry && !Array.from({ length: need }, (_, k) => k + 1).every((n) => page.has(n))) continue;
    const known = Array.from({ length: need }, (_, k) => k + 1);
    out.push({ page: [...page], lost: known.filter((n) => !page.has(n)), at: t });
    for (const n of page) seen.add(n);
    free = t + 100;
  }
  return out;
}

test("every choice of machines agrees with a run by the clock", () => {
  for (const picks of every(4)) {
    for (const carry of [false, true]) {
      const slow = byClock(picks, carry);
      session(picks, carry).forEach((l, i) => {
        assert.equal(l.read, slow[i].page.length, `${picks} ${carry} ${i}`);
        assert.deepEqual(l.missing, slow[i].lost);
        assert.equal(Math.round(l.answered * 100), slow[i].at);
      });
    }
  }
});

test("with the position sent along nothing ever goes missing", () => {
  for (const picks of every(4)) assert.ok(session(picks, true).every((l) => !l.missing.length));
});

test("the text's claims", () => {
  const open = session(OPENING, false);
  assert.deepEqual(open.map((l) => l.missing), [[6], [], [6, 7], []]);
  // Staying with one follower: only the first page can lack something.
  for (const m of ["near", "far"] as Machine[]) {
    const loads = session([m, m, m, m], false);
    const reads = loads.map((l) => l.read);
    assert.deepEqual(reads, [...reads].sort((a, b) => a - b));
  }
  assert.deepEqual(session(["near", "near", "near", "near"], false).map((l) => l.missing.length), [1, 0, 0, 0]);
  assert.deepEqual(session(["far", "far", "far", "far"], false).map((l) => l.missing.length), [2, 2, 1, 0]);
  const near = session(["near", "near", "far", "leader"], true);
  assert.deepEqual(near.map((l) => +(l.answered - l.asked).toFixed(2)), [0.4, 0, 2.5, 0]);
});

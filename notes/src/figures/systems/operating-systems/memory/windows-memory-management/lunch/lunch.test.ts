// The figure's numbers come from refsim.py; a second implementation has to
// reach the same ones, and what the figure says about a return has to hold.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { FRAMES, LAST, PAGES, jobWaits, steps, type Rule } from "./model.ts";
import { areas, bill } from "./render.ts";
import { simulate, unpack, type Pass, type Trace } from "./simulate.ts";

const dir = new URL("../../../../../../../content/systems/operating-systems/memory/windows-memory-management-experiments/", import.meta.url);
const packed = JSON.parse(readFileSync(new URL("traces.packed.json", dir), "utf8"));
const [gcc, bzip2, xz]: Trace[] = ["cc1", "bzip2", "xz"].map((n) => unpack(packed[n]));
const RULES: Record<Rule, [boolean, number, boolean]> = { oldest: [false, 5, true], reuse: [true, 1, false], trim: [false, 1, true], lists: [true, 1, true] };

function lunch(rule: Rule, k: number, back: boolean) {
  const passes: Pass[] = gcc.epochs.map((_, e) => ({ run: [[0, e]], phase: 0 }));
  for (let e = 0; e < k; e++) passes.push({ run: [[1, e]], phase: 1 });
  if (back) {
    passes.push({ run: [], exit: [1], phase: 2 });
    gcc.epochs.forEach((_, e) => passes.push({ run: [[0, e]], phase: 3 }));
  }
  const [priorityLists, priority, priorityTrim] = RULES[rule];
  return simulate([{ trace: gcc, priority: 5, wsMax: Infinity }, { trace: xz, priority, wsMax: Infinity }], passes, { frames: FRAMES, priorityLists, priorityTrim });
}

for (const rule of Object.keys(RULES) as Rule[]) {
  test(`${rule}: every step matches, and every frame is accounted for`, () => {
    const r = lunch(rule, LAST, false);
    const got = r.snaps.slice(gcc.epochs.length - 1).map((s) => {
      const wait = s.standby[0] + s.modified[0];
      return [s.ws[0], wait, PAGES - s.ws[0] - wait, s.ws[1], s.standby[1] + s.modified[1], s.avail0];
    });
    assert.deepEqual(got, data.rules[rule].steps);
    for (const [use, wait, , ws, sb, zero] of got) assert.equal(use + wait + ws + sb + zero, FRAMES);
    assert.deepEqual([r.phases[1][1].soft, r.phases[1][1].hard], data.rules[rule].job);
  });

  test(`${rule}: gcc's faults on return are its waiting and its lost pages`, () => {
    for (const k of [2, 5, 11, 20, 33, 57]) {
      const back = lunch(rule, k, true).phases[3][0];
      const [, wait, lost] = steps(rule)[k];
      assert.deepEqual([back.soft, back.hard], [wait, lost], `after ${k}`);
      const ref = (data.rules[rule].returns as Record<string, number[]>)[k];
      if (ref) assert.deepEqual([back.soft, back.hard], ref);
    }
  });
}

test("a hard maximum of 512 pages: the counts in the text", () => {
  const n = Math.max(gcc.epochs.length, bzip2.epochs.length);
  const last = (t: Trace, e: number) => e === t.epochs.length - 1;
  const passes: Pass[] = Array.from({ length: n }, (_, e) => ({
    run: [[gcc, 0] as const, [bzip2, 1] as const].filter(([t]) => e < t.epochs.length).map(([, p]) => [p, e] as [number, number]),
    exit: [[gcc, 0] as const, [bzip2, 1] as const].filter(([t]) => last(t, e)).map(([, p]) => p),
    phase: 0,
  }));
  const run = (wsMax: number) => {
    const t = simulate([{ trace: gcc, priority: 5, wsMax }, { trace: bzip2, priority: 5, wsMax }], passes, { frames: 2048, priorityLists: true }).totals[0];
    return [t.soft, t.hard];
  };
  assert.deepEqual(run(Infinity), [215, 476]);
  assert.deepEqual(run(512), [19833, 446]);
  assert.deepEqual(data.capped, { "0": run(Infinity), "512": run(512) });
});

test("eight lists alone change nothing, because only gcc's pages ever wait", () => {
  assert.deepEqual(data.rules.reuse, data.rules.oldest);
  assert.equal(jobWaits("oldest"), 0);
  assert.equal(jobWaits("reuse"), 0);
  assert.ok(jobWaits("trim") > 0);
});

test("the drawing covers every step and the bill adds up", () => {
  assert.equal(areas("oldest").match(/<path/g)?.length, 4);
  const nums = [...bill("oldest", LAST).matchAll(/<b>([\d,]+)</g)].map((m) => Number(m[1].replace(",", "")));
  assert.deepEqual(nums, [569, 353, 2718]);
  assert.equal(nums.reduce((a, b) => a + b), PAGES);
});

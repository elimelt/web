import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HOURS, OPENING, parse, solve, type Job } from "./model.ts";

/** The largest total, by leaving the first job out or keeping it. */
const most = (jobs: Job[]): number => {
  if (!jobs.length) return 0;
  const [job, ...rest] = jobs;
  return Math.max(most(rest), job.value + most(rest.filter((j) => j.end <= job.start || job.end <= j.start)));
};

let seed = 11;
const roll = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;

test("pins cover every job, and cost what the best jobs are worth", () => {
  for (let t = 0; t < 3000; t++) {
    const jobs = Array.from({ length: t % 10 }, (): Job => {
      const start = roll(HOURS - 1);
      return { start, end: Math.min(HOURS, start + 1 + roll(5)), value: roll(10) };
    });
    const { pins, kept, total, worth } = solve(jobs);
    for (const { start, end, value } of jobs) assert.ok(pins.filter((p) => start < p.at && p.at <= end).reduce((s, p) => s + p.price, 0) >= value);
    for (const a of kept) for (const b of kept) assert.ok(a === b || jobs[a].end <= jobs[b].start || jobs[b].end <= jobs[a].start);
    // "Every pin lies inside exactly one kept job."
    for (const p of pins) assert.equal(kept.filter((i) => jobs[i].start < p.at && p.at <= jobs[i].end).length, 1);
    assert.equal(total, worth);
    assert.equal(worth, most(jobs));
  }
});

test("the states the page shows are the ones it describes", () => {
  const { pins, kept, total } = solve(parse(OPENING));
  assert.deepEqual(pins.map((p) => [p.at, p.price]), [[3, 3], [5, 1], [8, 2], [10, 3]]);
  assert.deepEqual([kept, total], [[0, 3], 9]);
  const note = readFileSync(new URL("../../../../../../content/algorithms/design-techniques/greedy-algorithms.mdx", import.meta.url), "utf8");
  const states = [...note.matchAll(/<Try on="prices" do="([^"]+)"/g)].map((m) => solve(parse(m[1])));
  assert.deepEqual(states.map((s) => [s.kept, s.total]), [[[1], 10], [[0, 2], 4], [[0, 3], 9], [[0, 3], 9], [[0, 2, 4], 3]]);
  // Pins at one moment would be drawn on top of each other.
  for (const s of [...states, { pins }]) assert.equal(new Set(s.pins.map((p) => p.at)).size, s.pins.length);
});

test("with every value 1, the first pass is ends first and the second drops nothing", () => {
  for (let t = 0; t < 1000; t++) {
    const jobs = Array.from({ length: t % 10 }, (): Job => {
      const start = roll(HOURS - 1);
      return { start, end: Math.min(HOURS, start + 1 + roll(5)), value: 1 };
    });
    const endsFirst: number[] = [];
    let last = 0;
    for (const i of jobs.map((_, i) => i).sort((a, b) => jobs[a].end - jobs[b].end)) {
      if (jobs[i].start < last) continue;
      endsFirst.push(i);
      last = jobs[i].end;
    }
    const { pins, kept } = solve(jobs);
    assert.deepEqual(pins.map((p) => [p.job, p.price]), endsFirst.map((i) => [i, 1]));
    assert.deepEqual(kept, endsFirst);
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { JOBS, TURN, handOut, mostAtOnce, type Job } from "./model.ts";

/** Fewest machines, by trying every way to share the jobs out. */
function fewest(jobs: Job[], used: Job[][] = []): number {
  if (!jobs.length) return used.length;
  const [job, ...rest] = jobs;
  const ways = used.flatMap((m, i) => (m.every(([s, e]) => e <= job[0] || job[1] <= s) ? [fewest(rest, used.with(i, [...m, job]))] : []));
  return Math.min(...ways, fewest(rest, [...used, [job]]));
}

test("the four jobs drawn need two machines, and sorting by end takes three", () => {
  assert.equal(fewest(JOBS), 2);
  assert.equal(mostAtOnce(JOBS), 2);
  assert.deepEqual(handOut(JOBS, "end"), { order: [0, 1, 3, 2], machines: [[0, 3], [1], [2]] });
  assert.deepEqual(handOut(JOBS, "start"), { order: [0, 1, 2, 3], machines: [[0, 2], [1, 3]] });
  assert.deepEqual(JOBS[TURN], [1, 4]);
});

test("sorting by start uses the fewest, which is the most that run at once", () => {
  let seed = 3;
  const roll = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
  for (let t = 0; t < 600; t++) {
    const jobs = Array.from({ length: 1 + (t % 7) }, (): Job => {
      const s = roll(8);
      return [s, s + 1 + roll(5)];
    });
    const used = handOut(jobs, "start").machines.length;
    assert.equal(used, fewest(jobs));
    assert.equal(used, mostAtOnce(jobs));
    assert.ok(handOut(jobs, "end").machines.length >= used);
  }
});

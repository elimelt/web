import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HOURS, OPENING, PINNED, RULES, best, greedy, keys, next, overlap, parse, shift, stretch, view, type Job, type Rule, type View } from "./model.ts";

const root = new URL("../../../../../../content/algorithms/design-techniques/", import.meta.url);

function* orders(ids: number[]): Generator<number[]> {
  if (ids.length < 2) yield ids;
  else for (const [i, x] of ids.entries()) for (const rest of orders(ids.toSpliced(i, 1))) yield [x, ...rest];
}

/** The rule as a person would run it, for every order of the list, with a stable sort. */
function slow(jobs: Job[], rule: Rule): number {
  const key = keys(jobs, rule);
  let worst = Infinity;
  for (const order of orders(jobs.map((_, i) => i))) {
    const kept: Job[] = [];
    for (const i of order.toSorted((a, b) => key[a] - key[b])) if (kept.every((k) => jobs[i][1] <= k[0] || k[1] <= jobs[i][0])) kept.push(jobs[i]);
    worst = Math.min(worst, kept.length);
  }
  return worst;
}

const most = (jobs: Job[]): number => {
  if (!jobs.length) return 0;
  const [[s, e], ...rest] = jobs;
  return Math.max(most(rest), 1 + most(rest.filter(([a, b]) => b <= s || e <= a)));
};

let seed = 7;
const roll = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
const random = (n: number): Job[] =>
  Array.from({ length: n }, () => {
    const s = roll(HOURS - 1);
    return [s, Math.min(HOURS, s + 1 + roll(5))] as Job;
  });

test("every rule keeps what the slowest possible run keeps", () => {
  for (let t = 0; t < 250; t++) {
    const jobs = random(1 + (t % 6));
    for (const { id } of RULES) {
      const kept = greedy(jobs, id);
      assert.equal(kept.length, slow(jobs, id), `${id} ${jobs.join(" ")}`);
      assert.ok(kept.every((a) => kept.every((b) => a === b || !overlap(jobs[a], jobs[b]))));
    }
  }
});

const touched = (jobs: Job[], v: View): boolean => jobs.every(([s, e]) => v.pins.some((p) => (p.after ? s <= p.at && p.at < e : s < p.at && p.at <= e)));

test("the best is the best, ends first reaches it, and both kinds of pins touch every job", () => {
  for (let t = 0; t < 2000; t++) {
    const jobs = random(t % 11);
    const v = view(jobs, "ends");
    assert.equal(v.most, most(jobs));
    assert.equal(v.score.ends, v.most);
    assert.deepEqual(v.better, []);
    assert.ok(touched(jobs, v));
    assert.ok(2 * v.score.shortest >= v.most);
    const short = view(jobs, "shortest");
    assert.ok(touched(jobs, short));
    assert.equal(short.pins.length, 2 * short.kept.length);
  }
});

test("at the opening, three rules keep 3 of 4 and the earliest finish keeps 4", () => {
  const { rule, jobs } = parse(OPENING);
  assert.equal(jobs.length, 8);
  const v = view(jobs, rule);
  assert.equal(v.most, 4);
  assert.deepEqual(v.score, { starts: 3, shortest: 3, fewest: 3, ends: 4 });
});

test("chains: no rule loses on five jobs, and two more jobs beat fewest overlaps", () => {
  const { rule, jobs } = parse("fewest 0-2 1-4 3-5 4-7 6-8");
  assert.equal(rule, "fewest");
  for (const { id } of RULES) assert.equal(greedy(jobs, id).length, 3);
  // Pressing "add a job" twice.
  const six = [...jobs, next(jobs)];
  const seven = [...six, next(six)];
  assert.equal(greedy(six, "fewest").length, most(six));
  const v = view(seven, "fewest");
  assert.deepEqual([v.kept, v.better, v.keys], [[0, 3, 6], [0, 2, 4, 6], [1, 2, 2, 2, 2, 2, 1]]);
  const note = readFileSync(new URL("greedy-algorithms.mdx", root), "utf8");
  assert.ok(note.includes(`do="fewest ${seven.map((j) => j.join("-")).join(" ")}"`));
});

test("nine jobs lose even with the kindest ties", () => {
  const jobs = parse("fewest 1-3 1-4 2-4 3-6 4-7 6-9 7-10 8-11 9-11").jobs;
  const key = keys(jobs, "fewest");
  const kindest = (left: number[], kept: number[]): number => {
    const open = left.filter((i) => kept.every((k) => !overlap(jobs[i], jobs[k])));
    if (!open.length) return kept.length;
    const low = Math.min(...open.map((i) => key[i]));
    return Math.max(...open.filter((i) => key[i] === low).map((i) => kindest(open.filter((k) => k !== i), [...kept, i])));
  };
  assert.equal(kindest(jobs.map((_, i) => i), []), 3);
  assert.equal(most(jobs), 4);
});

test("each figure state the text sets shows what the text says", () => {
  const note = readFileSync(new URL("greedy-algorithms.mdx", root), "utf8");
  const states = [...note.matchAll(/<Try on="(?:break|pins)" do="([^"]+)"/g)].map((m) => parse(m[1]));
  assert.ok(states.length >= 5);
  states.push(parse(PINNED));
  for (const { rule, jobs } of states) {
    const v = view(jobs, rule);
    if (rule === "ends") assert.equal(v.pins.length, v.most);
    else assert.ok(v.score[rule] < v.most, `${rule} ${jobs.join(" ")}`);
  }
});

test("jobs stay on the day and keep at least an hour", () => {
  assert.deepEqual(shift([1, 3], -9), [0, 2]);
  assert.deepEqual(shift([1, 3], 99), [HOURS - 2, HOURS]);
  assert.deepEqual(stretch([1, 3], "start", 9), [2, 3]);
  assert.deepEqual(stretch([1, 3], "end", 99), [1, HOURS]);
  assert.deepEqual(next([[10, 12]]), [0, 2]);
  assert.deepEqual(best([]), []);
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { RANKS, SETS, finish, mean, present, pull, responses, run, type Job, type Policy } from "./model.ts";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const PY = HERE.replace(/src\/figures\/(.*)\/fifo-sjf-srpt-rr-and-mlfq\/Lanes\/$/, "content/$1/policy-experiments");

let seed = 7;
const rnd = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
const some = (): Job[] =>
  Array.from({ length: 1 + rnd(6) }, () => ({ arrived: rnd(12), size: 1 + rnd(8), guess: 1 + rnd(8) })).sort((a, b) => a.arrived - b.arrived);
const cases = Array.from({ length: 300 }, some);

test("every policy finishes each job when ranks.py does", () => {
  const script = "import json,sys\nfrom ranks import *\nout=[]\nfor js in json.load(sys.stdin):\n r={}\n for p in RANK:\n  jobs=[Job(j['arrived'],j['size'],j['guess']) for j in js]\n  run(jobs,RANK[p]); r[p]=[j.done for j in jobs]\n out.append(r)\nprint(json.dumps(out))";
  const theirs = JSON.parse(execFileSync("python3", ["-c", script], { cwd: PY, input: JSON.stringify(cases) }).toString());
  cases.forEach((jobs, i) => {
    for (const p of Object.keys(RANKS) as Policy[]) assert.deepEqual(finish(jobs, run(jobs, p)), theirs[i][p], `${p} ${JSON.stringify(jobs)}`);
  });
});

test("no policy ever has fewer jobs present than SRPT", () => {
  for (const jobs of cases) {
    const floor = present(jobs, run(jobs, "SRPT"));
    for (const p of Object.keys(RANKS) as Policy[]) present(jobs, run(jobs, p)).forEach((n, t) => assert.ok(n >= floor[t]));
  }
});

test("brute force finds nothing below SRPT", () => {
  for (const jobs of cases.filter((c) => c.reduce((s, j) => s + j.size, 0) <= 12).slice(0, 60)) {
    let best = Infinity;
    const go = (t: number, left: number[], sum: number): void => {
      if (sum >= best) return;
      if (left.every((x) => !x)) return void (best = sum);
      const here = left.map((x, i) => (x && jobs[i].arrived <= t ? i : -1)).filter((i) => i >= 0);
      if (!here.length) return go(t + 1, left, sum);
      for (const i of here) go(t + 1, left.map((x, k) => (k === i ? x - 1 : x)), sum + here.length);
    };
    go(0, jobs.map((j) => j.size), 0);
    const srpt = responses(jobs, run(jobs, "SRPT")).reduce((a, b) => a + b, 0);
    assert.equal(srpt, best);
  }
});

test("pulling a job forward keeps all the work and only moves the others later", () => {
  for (const jobs of cases) {
    const slots = run(jobs, "FIFO");
    const j = rnd(jobs.length);
    const t = jobs[j].arrived;
    if (finish(jobs, slots)[j] <= t || slots.includes(-1)) continue;
    const next = pull(slots, j, t);
    assert.equal(next.length, slots.length);
    jobs.forEach((job, i) => {
      assert.equal(next.filter((x) => x === i).length, job.size);
      assert.ok(next.indexOf(i) >= job.arrived);
    });
  }
});

const m = (set: keyof typeof SETS, p: Policy): number => mean(responses([...SETS[set]], run([...SETS[set]], p)));

test("the numbers in the text", () => {
  assert.equal(m("together", "FIFO"), 11);
  assert.equal(m("together", "SRPT").toFixed(1), "6.3");
  assert.deepEqual((["FIFO", "SJF", "RR", "FB", "MLFQ", "SRPT", "guessed", "bounce"] as Policy[]).map((p) => m("arriving", p)), [11.6, 9.4, 8.2, 7, 7, 5.8, 9.4, 7.2]);
  assert.deepEqual(run([...SETS.arriving], "guessed"), run([...SETS.arriving], "SJF"));
  // Equal sizes: SRPT is FIFO, and the policies that favour the young are the worst.
  assert.deepEqual(run([...SETS.equal], "SRPT"), run([...SETS.equal], "FIFO"));
  console.log((["FIFO", "SJF", "RR", "FB", "MLFQ", "SRPT"] as Policy[]).map((p) => `${p} ${m("equal", p)}`).join(", "));
});

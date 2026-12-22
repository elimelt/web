// Checks the dispatch figure: least-work-left dispatch against a separate
// event-driven simulation of one shared FCFS queue, the fixed policies'
// long-run means against the M/M/1 and M/M/c formulas and against
// queue_experiments.py (a separate Python simulator), the "waited beside an
// idle server" count, and the build-time markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const m = await load("components/queue-dispatch/model.ts");
const r = await load("components/queue-dispatch/render.ts");
const exact = await load("components/queue-lab/model.ts");

const close = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${what}: got ${got}, want ${want} within ${rel * 100}%`);

/** One shared FCFS queue, simulated event by event: a server that comes free takes the head of the queue. */
function sharedQueue(jobs, servers) {
  const start = new Array(jobs.length);
  const departures = [];
  const queue = [];
  let free = servers;
  let k = 0;
  while (k < jobs.length || queue.length) {
    const arrival = k < jobs.length ? jobs[k].arrival : Infinity;
    const departure = departures.length ? Math.min(...departures) : Infinity;
    if (arrival <= departure) {
      if (free > 0) {
        free--;
        start[k] = arrival;
        departures.push(arrival + jobs[k].size);
      } else queue.push(k);
      k++;
    } else {
      departures.splice(departures.indexOf(departure), 1);
      if (queue.length) {
        const j = queue.shift();
        start[j] = departure;
        departures.push(departure + jobs[j].size);
      } else free++;
    }
  }
  return start;
}

test("least work left starts every job when one shared FCFS queue would", () => {
  for (const [servers, rho, seed] of [[2, 0.8, 1], [4, 0.9, 2], [4, 0.95, 3], [8, 0.7, 4]]) {
    const jobs = m.makeJobs(seed, 3000, servers, rho);
    const placed = m.runPolicy("lwl", jobs, servers, seed);
    const start = sharedQueue(jobs, servers);
    placed.forEach((p, k) => assert.ok(Math.abs(p.start - start[k]) < 1e-9, `${servers} servers, job ${k}: ${p.start} vs ${start[k]}`));
  }
});

test("every placement respects FCFS, and the idle count is zero for queue-aware policies", () => {
  const jobs = m.makeJobs(9, 5000, 4, 0.9);
  for (const policy of Object.keys(m.POLICIES)) {
    const placed = m.runPolicy(policy, jobs, 4, 9);
    const last = [0, 0, 0, 0];
    placed.forEach((p, k) => {
      assert.ok(p.start >= jobs[k].arrival - 1e-12 && p.start >= last[p.server] - 1e-12);
      assert.ok(Math.abs(p.finish - p.start - jobs[k].size) < 1e-12);
      last[p.server] = p.finish;
    });
    const s = m.score(jobs, placed);
    if (policy === "lwl" || policy === "jsq") assert.equal(s.besideIdle, 0, policy);
    else assert.ok(s.besideIdle > 100, `${policy} leaves servers idle beside waiting jobs`);
  }
});

test("long runs match M/M/1 for random dispatch and M/M/c for least work left", () => {
  const jobs = m.makeJobs(21, 400_000, 4, 0.9);
  const skip = (placed) => {
    const tail = jobs.slice(40_000);
    return m.score(tail, placed.slice(40_000)).mean;
  };
  close(skip(m.runPolicy("random", jobs, 4, 21)), 1 / (1 - 0.9), 0.05, "random, M/M/1 at 0.9");
  close(skip(m.runPolicy("lwl", jobs, 4, 21)), exact.mmcMean(4, 0.9), 0.03, "least work left, M/M/4 at 0.9");
});

test("shortest queue and round robin agree with queue_experiments.py at 16 servers", () => {
  const file = path.join(here, "../../../../content/systems/scheduling/0-foundations/queueing-lab/queue_experiments_results.json");
  const rows = JSON.parse(readFileSync(file, "utf8")).dispatch.filter((x) => x.dist === "exp" && x.rho === 0.9 && x.servers === 16);
  const jobs = m.makeJobs(33, 400_000, 16, 0.9);
  for (const policy of ["jsq", "rr"]) {
    const placed = m.runPolicy(policy, jobs, 16, 33);
    const mean = m.score(jobs.slice(40_000), placed.slice(40_000)).mean;
    close(mean, rows.find((x) => x.policy === policy).sim.mean.mean, 0.04, policy);
  }
});

test("replaying a policy's choices as the reader's gives the policy's score", () => {
  const s = r.stateFrom({});
  const jobs = r.jobsOf(s);
  const placed = m.runPolicy("jsq", jobs, s.servers, s.seed);
  s.choices = placed.map((p) => p.server);
  assert.deepEqual(m.score(jobs, r.replay(s, jobs).placed), m.score(jobs, placed));
  assert.match(r.statusHtml(s, jobs), /^All 40 jobs placed/);
  assert.ok(!/<button[^>]*class="qd-lane"(?![^>]*disabled)/.test(r.lanesHtml(s, jobs, true)), "no lane takes a job once all are placed");
});

test("build-time markup: the first arrival, four disabled lanes and the policies' full-run scores", () => {
  const html = r.render({ caption: "c" });
  assert.ok(!/NaN|undefined|Infinity/.test(html));
  assert.equal((html.match(/<button type="button" class="qd-lane"[^>]*disabled/g) ?? []).length, 4);
  assert.match(html, /name="restart" disabled/);
  assert.match(html, /Job <strong>1<\/strong> of 40/);
  assert.equal((html.match(/<tr( class="qd-you")?><th scope="row">/g) ?? []).length, 5);
  // Random dispatch leaves jobs waiting beside idle servers on the default jobs; least work left never does.
  const s = r.stateFrom({});
  const jobs = r.jobsOf(s);
  const random = m.score(jobs, m.runPolicy("random", jobs, 4, s.seed));
  const lwl = m.score(jobs, m.runPolicy("lwl", jobs, 4, s.seed));
  assert.ok(random.besideIdle > 10 && lwl.besideIdle === 0 && lwl.mean < random.mean / 2);
});

test("the note's caption numbers are the default jobs' scores", () => {
  const s = r.stateFrom({ servers: 4, rho: 0.9, jobs: 40, seed: 5 });
  const jobs = r.jobsOf(s);
  const random = m.score(jobs, m.runPolicy("random", jobs, 4, 5));
  const lwl = m.score(jobs, m.runPolicy("lwl", jobs, 4, 5));
  assert.equal(random.mean.toFixed(2), "3.40");
  assert.equal(random.besideIdle, 23);
  assert.equal(lwl.mean.toFixed(2), "1.44");
  assert.equal(lwl.besideIdle, 0);
});

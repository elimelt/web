// Checks the skew figure against the harness beside the note: the hash
// partitioner against mr.py's port (figure-trace.json), the reducer loads of
// every plan the harness ran against the records its jobs shuffled
// (results.json), the figure's measured times against the raw runs, and the
// fitted rate against a fit computed here from the raw runs. Then the plan
// operations, and the rendered figure.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/shuffle-join/model.ts");
const r = await load("components/shuffle-join/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/databases/derived-data/ch10-batch-processing-experiments");
const ref = JSON.parse(readFileSync(path.join(exp, "figure-trace.json"), "utf8"));
const results = JSON.parse(readFileSync(path.join(exp, "results.json"), "utf8"));

const taskRecords = (run) => [...run.reduce].sort((a, b) => a.task - b.task).map((x) => x.records);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

test("Text.hashCode matches the Python port", () => {
  for (const [key, h] of Object.entries(ref.hash)) assert.equal(m.textHash(key), h, key);
  // Java's 31h + b recurrence from h = 1: "UA" = 31(31 + 85) + 65.
  assert.equal(m.textHash("UA"), 31 * (31 + 85) + 65);
  assert.equal(m.textHash(""), 1);
  assert.equal(m.partition("UA", 4), (31 * (31 + 85) + 65) % 4);
});

test("hash plans reproduce the records the measured jobs shuffled", () => {
  assert.equal(m.FLIGHTS, results.meta.flights);
  assert.deepEqual(m.loads(m.hashPlan(4), 4), ref.carrier_loads_r4);
  for (const name of ["join-carrier-r4", "join-carrier-r8"]) {
    const rr = Number(name.at(-1));
    for (const run of results.runs[name]) assert.deepEqual(m.loads(m.hashPlan(rr), rr), taskRecords(run), name);
  }
});

test("Pig's plan at 8 reducers is the harness's, and its loads match within one record per map task", () => {
  const run = results.runs["join-carrier-r8-skewed"][0];
  const plan = m.pigPlan(8);
  for (const [k, [start, n]] of Object.entries(run.plan)) assert.deepEqual(plan[k], Array.from({ length: n }, (_, i) => (start + i) % 8), k);
  for (const c of m.CARRIERS) if (!(c.key in run.plan)) assert.equal(plan[c.key].length, 1, c.key);
  // mr.py deals in turn within each of its 8 flight map tasks, so a reducer can differ by at most 8 records.
  const got = m.loads(plan, 8);
  taskRecords(run).forEach((want, p) => assert.ok(Math.abs(got[p] - want) <= 8, `reducer ${p}: ${got[p]} vs ${want}`));
  // At 4 reducers no carrier exceeds a mean reduce input, so the rule changes nothing.
  assert.deepEqual(m.pigPlan(4), m.hashPlan(4));
});

test("the measured times are the raw runs' medians, and plans find their job", () => {
  for (const job of m.JOBS) {
    const runs = results.runs[job.name];
    assert.equal(job.runs, runs.length);
    assert.ok(Math.abs(job.slowest_ms - median(runs.map((x) => Math.max(...x.reduce.map((t) => t.dur)) * 1000))) < 0.06, job.name);
    job.tasks.forEach((t, p) => {
      assert.equal(t.records, taskRecords(runs[0])[p]);
      assert.ok(Math.abs(t.ms - median(runs.map((x) => x.reduce.find((y) => y.task === p).dur * 1000))) < 0.06);
    });
  }
  assert.equal(m.measuredJob(m.hashPlan(4), 4).name, "join-carrier-r4");
  assert.equal(m.measuredJob(m.hashPlan(8), 8).name, "join-carrier-r8");
  assert.equal(m.measuredJob(m.pigPlan(8), 8).name, "join-carrier-r8-skewed");
  assert.equal(m.measuredJob(m.greedyPlan(4), 4), undefined);
  assert.equal(m.measuredJob(m.hashPlan(5), 5), undefined);
});

test("the estimate's rate is the least-squares fit through the origin of every measured task", () => {
  // Fitted here from results.json directly: per-task medians over the runs.
  let xy = 0;
  let xx = 0;
  let n = 0;
  for (const name of ["join-carrier-r4", "join-carrier-r8", "join-carrier-r8-skewed"]) {
    const runs = results.runs[name];
    for (let p = 0; p < runs[0].reduce.length; p++) {
      const rec = taskRecords(runs[0])[p];
      const ms = median(runs.map((x) => x.reduce.find((y) => y.task === p).dur * 1000));
      xy += rec * ms;
      xx += rec * rec;
      n++;
    }
  }
  assert.ok(Math.abs(m.MS_PER_RECORD - xy / xx) / (xy / xx) < 1e-3);
  assert.equal(m.TASKS_FITTED, n);
});

test("the numbers the note quotes", () => {
  const ratio = (plan, rr) => m.summarize(plan, rr).ratio;
  assert.equal(ratio(m.hashPlan(4), 4).toFixed(2), "2.84");
  assert.equal((m.summarize(m.hashPlan(4), 4).max / m.FLIGHTS).toFixed(2), "0.71");
  assert.equal(ratio(m.hashPlan(8), 8).toFixed(2), "3.76");
  assert.equal(ratio(m.pigPlan(8), 8).toFixed(2), "1.71");
  assert.equal(ratio(m.greedyPlan(4), 4).toFixed(2), "1.04");
  assert.equal(Math.round(m.summarize(m.hashPlan(8), 8).slowest), 119);
  assert.equal(Math.round(m.summarize(m.pigPlan(8), 8).slowest), 47);
  assert.equal(Math.round(m.summarize(m.hashPlan(4), 4).slowest), 207);
});

test("plan operations: loads conserve records, toggling splits and never empties a carrier", () => {
  for (let rr = m.R_MIN; rr <= m.R_MAX; rr++) {
    for (const make of Object.values(m.PRESETS)) {
      const plan = make(rr);
      const l = m.loads(plan, rr);
      const rows = Object.values(plan).reduce((a, ps) => a + ps.length, 0);
      assert.equal(l.reduce((a, b) => a + b, 0), m.FLIGHTS + rows);
      assert.ok(m.summarize(plan, rr).max <= m.scale(rr, m.summarize(plan, rr).max));
    }
    // Largest first is never worse than the hash partitioner.
    assert.ok(m.summarize(m.greedyPlan(rr), rr).max <= m.summarize(m.hashPlan(rr), rr).max);
  }
  let plan = m.hashPlan(4);
  const p0 = plan.UA[0];
  plan = m.toggle(plan, "UA", (p0 + 1) % 4);
  assert.deepEqual(plan.UA, [p0, (p0 + 1) % 4]);
  assert.deepEqual(m.shares(58665, 2), [29333, 29332]);
  plan = m.toggle(plan, "UA", p0);
  assert.deepEqual(plan.UA, [(p0 + 1) % 4]);
  assert.equal(m.toggle(plan, "UA", (p0 + 1) % 4), plan, "the last reducer stays ticked");
  // Encoding round-trips, and decoding drops reducers beyond the count.
  assert.deepEqual(m.decode(m.encode(m.pigPlan(8)), 8), m.pigPlan(8));
  assert.deepEqual(m.decode("UA:7 OO:9", 4).UA, [m.partition("UA", 4)]);
});

test("render: the finished figure, one row per carrier and one column per reducer", () => {
  for (const rr of [m.R_MIN, 4, m.R_MAX]) {
    const html = r.render({ reducers: rr });
    assert.doesNotMatch(html, /undefined|NaN/);
    const boxes = html.match(/<input type="checkbox"[^>]*>/g);
    assert.equal(boxes.length, m.CARRIERS.length * rr);
    for (const b of boxes) assert.match(b, /disabled/);
    assert.equal((html.match(/ checked/g) || []).length, m.CARRIERS.length);
    assert.equal((html.match(/class="sj-bar"/g) || []).length, rr);
    assert.equal((html.match(/class="sj-hot"/g) || []).length, 2);
    assert.match(html, /name="preset" value="hash" aria-pressed="true"/);
    assert.doesNotMatch(html, /name="(back|next|step)"/);
  }
  assert.match(r.render({}), /data-r="4"/);
  assert.match(r.summary(m.hashPlan(4), 4), /239,035.*2\.84.*207 ms<\/b>, measured/);
  assert.match(r.summary(m.greedyPlan(4), 4), /estimated/);
  // A split carrier shows its share in each of its cells.
  const split = r.grid(m.pigPlan(8), 8, false);
  assert.match(split, /<tr class="sj-split"><th scope="row">UA<\/th>/);
  assert.equal(r.kilo(29333), "29k");
  assert.equal(r.kilo(32), "<1k");
});

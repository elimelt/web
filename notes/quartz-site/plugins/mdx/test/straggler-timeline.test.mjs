// Checks the straggler timeline's simulator against straggler-lab/sim.py
// (a separate Python implementation, driving the same policy code that ran the
// loopback cluster), tick for tick, plus invariants the policies must keep.
// The reader's copies run through the same tick loop: replaying the copies
// each policy launched in the Python runs must reproduce those runs exactly,
// and random choices must keep the same invariants.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/straggler-timeline/model.ts");
const r = await load("components/straggler-timeline/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const cases = JSON.parse(readFileSync(path.join(here, "straggler-timeline.fixture.json"), "utf8"));

const setupOf = (c) => ({
  sizes: c.sizes,
  workers: c.workers,
  slow: c.slow,
  episodes: Object.fromEntries(Object.entries(c.episodes).map(([k, v]) => [Number(k), v])),
});

test("matches the Python simulator on every recorded case", () => {
  assert.ok(cases.length >= 48);
  for (const c of cases) {
    const got = m.simulate(c.policy, setupOf(c));
    const tag = `${c.scenario} seed ${c.seed} ${c.policy}`;
    assert.equal(got.makespan, c.makespan, `${tag}: makespan`);
    assert.equal(got.work, c.work, `${tag}: work`);
    assert.equal(got.backups, c.backups, `${tag}: backups`);
    assert.equal(got.won, c.won, `${tag}: won`);
    const rows = got.attempts.map((a) => [a.task, a.worker, a.start, a.end, Number(a.spec), Number(a.won)]);
    assert.deepEqual(rows, c.attempts, `${tag}: attempts`);
  }
});

test("percentile matches numpy's linear interpolation", () => {
  assert.equal(m.percentile([1, 2, 3, 4], 0.25), 1.75);
  assert.equal(m.percentile([5], 0.95), 5);
  assert.equal(m.percentile([10, 0, 20], 0.5), 10);
  assert.ok(Number.isNaN(m.percentile([], 0.5)));
});

test("invariants on generated scenarios", () => {
  for (const sc of m.SCENARIOS)
    for (let seed = 1; seed <= 25; seed++) {
      const setup = m.scenario(sc, seed);
      const base = m.simulate("none", setup);
      assert.equal(base.backups, 0);
      assert.equal(base.work, base.need, "no speculation does exactly the job's work");
      for (const p of m.POLICIES) {
        const res = m.simulate(p, setup);
        assert.ok(res.work >= res.need);
        // Every task finishes exactly once, and a worker runs one attempt at a time.
        const winners = res.attempts.filter((a) => a.won).map((a) => a.task).sort((a, b) => a - b);
        assert.deepEqual(winners, setup.sizes.map((_, i) => i));
        for (let w = 0; w < setup.workers; w++) {
          const mine = res.attempts.filter((a) => a.worker === w).sort((a, b) => a.start - b.start);
          for (let i = 1; i < mine.length; i++) assert.ok(mine[i].start >= mine[i - 1].end);
        }
        // A copy never runs on the worker that holds the original.
        for (const a of res.attempts.filter((x) => x.spec)) {
          const first = res.attempts.find((x) => x.task === a.task && !x.spec);
          assert.notEqual(first.worker, a.worker);
        }
        if (p === "late") {
          // SpeculativeCap: at most max(1, 10% of slots) backups at once.
          const specs = res.attempts.filter((x) => x.spec);
          for (const a of specs) assert.ok(specs.filter((b) => b.start <= a.start && b.end > a.start).length <= 1);
        }
        // A lower bound: the largest task at full speed.
        assert.ok(res.makespan >= Math.max(...setup.sizes) / m.NORMAL);
      }
      if (sc === "skew") {
        // Copies of a long task are just as long: speculation cannot shorten the job much.
        for (const p of m.POLICIES) assert.ok(m.simulate(p, setup).makespan >= base.makespan - m.TICKS_PER_TASK * 0.2);
      }
    }
});

test("copies launched by hand replay every recorded Python run exactly", () => {
  for (const c of cases) {
    const choices = new Map();
    c.attempts.forEach(([task, worker, start, , spec]) => {
      if (!spec) return;
      if (!choices.has(start)) choices.set(start, []);
      choices.get(start).push([task, worker]);
    });
    const p = m.play(setupOf(c), { choices, committed: new Set(), budget: Infinity, pause: false });
    const tag = `${c.scenario} seed ${c.seed} ${c.policy}`;
    assert.equal(p.paused, false);
    assert.equal(p.result.makespan, c.makespan, `${tag}: makespan`);
    assert.equal(p.result.work, c.work, `${tag}: work`);
    const rows = p.result.attempts.map((a) => [a.task, a.worker, a.start, a.end, Number(a.spec), Number(a.won)]);
    assert.deepEqual(rows, c.attempts, `${tag}: attempts`);
  }
});

// Plays a job to the end, choosing at each pause with `choose(p)`, which
// returns [task, worker] pairs (possibly invalid) or null to continue.
function playOut(setup, budget, choose) {
  const manual = { choices: new Map(), committed: new Set(), budget, pause: true };
  const pauses = [];
  for (let guard = 0; guard < 500; guard++) {
    const p = m.play(setup, manual);
    if (!p.paused) return { p, pauses, manual };
    pauses.push(p);
    const pick = manual.choices.has(p.now) ? null : choose(p);
    if (pick && pick.length) manual.choices.set(p.now, pick);
    else manual.committed.add(p.now);
  }
  throw new Error("did not finish");
}

test("pauses: only after every task has started, when a worker has just fallen idle", () => {
  for (const sc of m.SCENARIOS)
    for (let seed = 1; seed <= 8; seed++) {
      const setup = m.scenario(sc, seed);
      const base = m.simulate("none", setup);
      const { p, pauses } = playOut(setup, 3, () => null);
      // Continuing at every pause launches nothing: the run is the no-speculation run.
      assert.deepEqual(p.result.attempts, base.attempts);
      assert.ok(pauses.length > 0);
      for (const q of pauses) {
        assert.equal(q.attempts.filter((a) => !a.spec).length, setup.sizes.length, "every task has started");
        assert.ok(q.free.length > 0 && q.candidates.length > 0);
        assert.ok(q.attempts.some((a) => !a.running && a.end === q.now), "an attempt ended at this tick");
        for (const w of q.free) assert.ok(!q.attempts.some((a) => a.running && a.worker === w));
      }
    }
});

test("random copies keep the invariants and never slow the job", () => {
  const rnd = (seed) => {
    let x = seed >>> 0 || 1;
    return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  };
  for (const sc of m.SCENARIOS)
    for (let seed = 1; seed <= 12; seed++) {
      const setup = m.scenario(sc, seed);
      const base = m.simulate("none", setup);
      const g = rnd(seed * 31 + sc.length);
      const budget = 1 + (seed % 4);
      const { p } = playOut(setup, budget, (q) => {
        if (g() < 0.4) return null;
        // Sometimes an invalid choice (busy worker, the original's own worker); the model must skip it.
        const task = q.candidates[Math.floor(g() * q.candidates.length)];
        const worker = g() < 0.2 ? Math.floor(g() * setup.workers) : q.free[Math.floor(g() * q.free.length)];
        return [[task, worker]];
      });
      const res = p.result;
      assert.ok(res.backups <= budget);
      assert.ok(res.makespan <= base.makespan, "copies only use idle workers, so the job is never later");
      const winners = res.attempts.filter((a) => a.won).map((a) => a.task).sort((a, b) => a - b);
      assert.deepEqual(winners, setup.sizes.map((_, i) => i));
      for (let w = 0; w < setup.workers; w++) {
        const mine = res.attempts.filter((a) => a.worker === w).sort((a, b) => a.start - b.start);
        for (let i = 1; i < mine.length; i++) assert.ok(mine[i].start >= mine[i - 1].end);
      }
      for (const a of res.attempts.filter((x) => x.spec)) {
        const first = res.attempts.find((x) => x.task === a.task && !x.spec);
        assert.notEqual(first.worker, a.worker);
        assert.ok(a.start >= Math.max(...res.attempts.filter((x) => !x.spec).map((x) => x.start)));
      }
      if (sc === "skew") {
        // Every worker runs at the same speed, so a copy that starts later than
        // its original also finishes later: no copy wins, and the job time is unchanged.
        assert.equal(res.won, 0);
        assert.equal(res.makespan, base.makespan);
      }
    }
});

test("copying the slowest task by progress rate on the slow-node job matches LATE", () => {
  const setup = m.scenario("slow-node", 6);
  const { p } = playOut(setup, 3, (q) => {
    const run = q.attempts.filter((a) => a.running && q.candidates.includes(a.task) && q.now > a.start);
    run.sort((a, b) => a.done / (q.now - a.start) - b.done / (q.now - b.start));
    const a = run[0];
    const w = q.free.find((x) => x !== a.worker && !setup.slow.includes(x));
    return w === undefined ? null : [[a.task, w]];
  });
  assert.equal(p.result.makespan, m.simulate("late", setup).makespan);
});

const count = (html, re) => (html.match(re) ?? []).length;

test("render: the paused job with every control disabled, for each prop set in the note", () => {
  for (const props of [{ scenario: "slow-node", seed: 6 }, { scenario: "skew", seed: 3 }, { scenario: "noisy", seed: 2 }]) {
    const html = r.render(props);
    const cfg = r.config(props);
    const c = r.compute(cfg);
    const p = m.play(c.setup, r.freshManual(cfg));
    assert.ok(p.paused);
    assert.match(html, /<figure class="sgt"/);
    assert.equal(count(html, /class="sgt-bar/g), p.attempts.length);
    assert.equal(count(html, /class="sgt-idle/g), p.free.length);
    assert.equal(count(html, /class="sgt-proj"/g), p.attempts.filter((a) => a.running && a.done > 0).length);
    // Five rows to compare, each a radio, in the figure's own form.
    assert.equal(count(html, /type="radio" name="view"/g), 5);
    const controls = count(html, /<(button|input)\b/g);
    assert.equal(controls, 3 + 5);
    assert.equal(count(html, /<(button|input)\b[^>]*\bdisabled\b/g), controls);
    // The SVG controls appear only once the script runs.
    assert.doesNotMatch(html, /tabindex|data-task|data-lane/);
    assert.doesNotMatch(html, /NaN|undefined|\sid=/);
    assert.match(html, new RegExp(`${p.copiesLeft} copies of ${cfg.budget} left`));
  }
});

test("render: the interactive chart marks copyable tasks and, once one is selected, its lanes", () => {
  const cfg = r.config({ scenario: "slow-node", seed: 6 });
  const c = r.compute(cfg);
  const p = m.play(c.setup, r.freshManual(cfg));
  const html = r.viewChart(c, p, "you", r.W, true, null);
  assert.equal(count(html, /data-task="/g), p.candidates.filter((t) => r.lanesFor(p, t).length).length);
  assert.equal(count(html, /data-lane="/g), 0);
  const multi = m.play(c.setup, { ...r.freshManual(cfg), committed: new Set([p.now]) });
  const task = multi.candidates.find((t) => r.lanesFor(multi, t).length > 1);
  const sel = r.viewChart(c, multi, "you", r.W_NARROW, true, task);
  assert.equal(count(sel, /data-lane="/g), r.lanesFor(multi, task).length);
  assert.match(sel, new RegExp(`data-task="${task}"[^>]*aria-pressed="true"`));
  // A finished run and each policy's run draw one bar per attempt.
  for (const v of m.POLICIES) assert.equal(count(r.viewChart(c, p, v, r.W, true, null), /class="sgt-bar/g), c.results[v].attempts.length);
});

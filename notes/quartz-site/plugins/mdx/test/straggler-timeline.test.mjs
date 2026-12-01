// Checks the straggler timeline's simulator against straggler-lab/sim.py
// (a separate Python implementation, driving the same policy code that ran the
// loopback cluster), tick for tick, plus invariants the policies must keep.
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

test("render produces a finished figure with disabled controls", () => {
  for (const sc of m.SCENARIOS) {
    const html = r.render({ scenario: sc, policy: "late", seed: 3 });
    assert.match(html, /<figure class="sgt"/);
    assert.match(html, /disabled/);
    assert.doesNotMatch(html, /NaN|undefined/);
    assert.ok((html.match(/class="sgt-bar/g) ?? []).length >= 40);
  }
});

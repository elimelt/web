// Checks the progressive filling figure against an independent Python
// implementation in exact rational arithmetic (drf-lab/fill_ref.py, which
// wrote drf-filling.fixture.json), against the DRF paper's worked example,
// and against properties DRF guarantees on these instances.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/drf-filling/model.ts");
const r = await load("components/drf-filling/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const fx = JSON.parse(readFileSync(new URL("./drf-filling.fixture.json", import.meta.url), "utf8"));

const inst = (cap, demands) => ({ cap, users: demands.map((d, i) => ({ name: "ABCD"[i], demand: d })) });

test("the DRF paper's example: A gets 3 tasks, B gets 2, both at dominant share 2/3", () => {
  const run = m.fill(inst([9, 18], [[1, 4], [3, 1]]), "drf");
  assert.deepEqual(run.final, [3, 2]);
  assert.deepEqual(run.steps.map((s) => s.user), fx.paper_drf.order);
  const I = inst([9, 18], [[1, 4], [3, 1]]);
  assert.ok(Math.abs(m.dominant(I, run.final, 0) - 2 / 3) < 1e-12);
  assert.ok(Math.abs(m.dominant(I, run.final, 1) - 2 / 3) < 1e-12);
  assert.deepEqual(m.used(I, run.final), [9, 14]);
});

test("grant order matches the exact-arithmetic Python reference on 300 random instances", () => {
  for (const [k, c] of fx.cases.entries()) {
    for (const p of ["drf", "asset", "cpu"]) {
      const run = m.fill(inst(c.cap, c.demands), p);
      assert.deepEqual(run.steps.map((s) => s.user), c[p].order, `case ${k} ${p}`);
      assert.deepEqual(run.final, c[p].tasks, `case ${k} ${p}`);
    }
  }
});

test("every finished run is maximal: no user's next task fits", () => {
  for (const c of fx.cases) {
    for (const p of ["drf", "asset", "cpu"]) {
      const I = inst(c.cap, c.demands);
      const run = m.fill(I, p);
      if (run.stop === "limit") continue;
      const u = m.used(I, run.final);
      assert.ok(u[0] <= c.cap[0] && u[1] <= c.cap[1]);
      for (const d of c.demands) assert.ok(!(d[0] || d[1]) || u[0] + d[0] > c.cap[0] || u[1] + d[1] > c.cap[1]);
    }
  }
});

// With indivisible tasks DRF can leave a user below its 1/n slice (a few
// large tasks granted first can fill a resource), but not by more than the
// one-task shares allow: once user i is blocked, every user j holds at most
// i's dominant share plus one of j's own tasks, and i's resource is nearly
// full, so  s_i > (1 - sum_j delta_j) / n,  delta_j = one task's dominant share.
test("DRF meets the indivisible sharing-incentive bound s_i > (1 - sum of one-task shares) / n", () => {
  let below = 0;
  for (const [k, c] of fx.cases.entries()) {
    const I = inst(c.cap, c.demands);
    const run = m.fill(I, "drf");
    if (run.stop === "limit") continue;
    const n = I.users.length;
    const one = I.users.map((_, i) => m.dominant(I, I.users.map((_, j) => (j === i ? 1 : 0)), i));
    const slack = one.reduce((a, b) => a + b, 0);
    I.users.forEach((_, i) => {
      if (!(c.demands[i][0] || c.demands[i][1])) return;
      if (run.final[i] < m.partitionTasks(I, i)) below += 1;
      assert.ok(m.dominant(I, run.final, i) > (1 - slack) / n - 1e-12, `case ${k} user ${i}`);
    });
  }
  assert.ok(below > 0, "the fixture includes indivisibility shortfalls");
});

test("the bound is tight enough to matter when tasks are small", () => {
  const rand = mulberry32(7);
  let informative = 0;
  for (let k = 0; k < 500; k++) {
    const cap = [24 + Math.floor(rand() * 40), 24 + Math.floor(rand() * 100)];
    const n = 2 + Math.floor(rand() * 3);
    const demands = Array.from({ length: n }, () => [Math.floor((rand() * cap[0]) / (4 * n)), 1 + Math.floor((rand() * cap[1]) / (4 * n))]);
    const I = inst(cap, demands);
    const run = m.fill(I, "drf");
    assert.notEqual(run.stop, "limit");
    const one = I.users.map((_, i) => m.dominant(I, I.users.map((_, j) => (j === i ? 1 : 0)), i));
    const slack = one.reduce((a, b) => a + b, 0);
    if (slack < 1) informative += 1;
    I.users.forEach((_, i) => assert.ok(m.dominant(I, run.final, i) > (1 - slack) / n - 1e-12, `random ${k} user ${i}`));
  }
  assert.ok(informative > 400);
});

test("asset preset violates sharing incentive and DRF on the same cluster does not", () => {
  const p = m.preset("asset");
  const a = m.fill(p.inst, "asset");
  const d = m.fill(p.inst, "drf");
  assert.deepEqual(a.final, [4, 4]);
  assert.deepEqual(d.final, [6, 3]);
  assert.equal(m.partitionTasks(p.inst, 0), 6);
  assert.match(r.narration({ ...r.initialState({ preset: "asset" }) }), /violates sharing incentive/);
});

test("every preset and policy renders at every step without gaps", () => {
  for (const pr of m.PRESETS) {
    assert.match(r.render({ preset: pr.id }), /<figure class="df"/);
    for (const pol of ["drf", "asset", "cpu"]) {
      const st = r.initialState({ preset: pr.id });
      st.policy = pol;
      r.recompute(st);
      for (let k = 0; k <= st.run.steps.length; k++) {
        st.step = k;
        const html = r.chart(st) + r.narration(st) + r.results(st).join("");
        assert.doesNotMatch(html, /NaN|undefined|Infinity/);
      }
    }
  }
});

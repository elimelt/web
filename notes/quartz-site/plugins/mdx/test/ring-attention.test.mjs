// Checks the ring-attention stepper against three references: a NumPy
// implementation of the same ring on the same seeded inputs
// (content/ml/training-systems/distributed/context-parallelism/cp_figure_fixture.py),
// a direct softmax attention written here, and the closed forms for the work
// per rank under causal masking.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(path.join(here, "../../../../content/ml/training-systems/distributed/context-parallelism/figure-fixture.json"), "utf8"),
);
const model = await load("components/ring-attention/model.ts");
const view = await load("components/ring-attention/render.ts");

const inp = model.inputs(fixture.seed, fixture.S, fixture.D);

test("seeded inputs match the Python port of mulberry32 and Box-Muller", () => {
  for (const name of ["Q", "K", "V"])
    for (let i = 0; i < fixture.S; i++) for (let d = 0; d < fixture.D; d++) assert.ok(Math.abs(inp[name][i][d] - fixture[name][i][d]) < 1e-12, `${name}[${i}][${d}]`);
});

test("per-step work and the running max and normalizer match the NumPy ring", () => {
  assert.equal(fixture.cases.length, 18);
  for (const c of fixture.cases) {
    const r = model.run(inp, c.N, c.causal, c.layout);
    const tag = `N=${c.N} causal=${c.causal} ${c.layout}`;
    assert.deepEqual(r.entries, c.entries, tag);
    for (const row of fixture.rows) {
      c.trace[String(row)].forEach(([m, l], i) => {
        const st = r.trace[row][i];
        if (m === null) assert.equal(st.m, null, `${tag} row ${row} step ${i}`);
        else assert.ok(Math.abs(st.m - m) < 1e-12, `${tag} row ${row} step ${i} m`);
        assert.ok(Math.abs(st.l - l) < 1e-9 * Math.max(1, l), `${tag} row ${row} step ${i} l`);
      });
    }
    assert.ok(r.maxDiff < 1e-13, `${tag}: ${r.maxDiff}`);
  }
});

test("the model's direct attention matches the NumPy output and a second implementation", () => {
  // An independent direct attention: full score matrix, then row softmax.
  const { S, D, Q, K, V } = inp;
  const second = (causal) =>
    Q.map((q, i) => {
      const s = K.map((k, j) => (causal && j > i ? -Infinity : q.reduce((a, x, d) => a + x * k[d], 0) / Math.sqrt(D)));
      const mx = Math.max(...s);
      const p = s.map((x) => Math.exp(x - mx));
      const z = p.reduce((a, b) => a + b, 0);
      return Array.from({ length: D }, (_, d) => p.reduce((a, w, j) => a + w * V[j][d], 0) / z);
    });
  for (const causal of [true, false]) {
    const a = model.direct(inp, causal);
    const b = second(causal);
    const ref = causal ? fixture.direct_causal : fixture.direct_full;
    for (let i = 0; i < S; i++)
      for (let d = 0; d < D; d++) {
        assert.ok(Math.abs(a[i][d] - b[i][d]) < 1e-13);
        assert.ok(Math.abs(a[i][d] - ref[i][d]) < 1e-12);
      }
  }
});

test("the ring agrees with direct attention for many seeds, sizes and layouts", () => {
  for (let seed = 1; seed <= 12; seed++)
    for (const S of [16, 32, 48])
      for (const N of [2, 4, 8]) {
        if (S % (2 * N)) continue;
        const x = model.inputs(seed, S, 3);
        for (const kind of model.LAYOUTS)
          for (const causal of [true, false]) {
            const r = model.run(x, N, causal, kind);
            assert.ok(r.maxDiff < 1e-12, `seed ${seed} S ${S} N ${N} ${kind} ${causal}: ${r.maxDiff}`);
          }
      }
});

test("work per rank and the lockstep critical path match the closed forms", () => {
  for (const S of [16, 32, 64])
    for (const N of [2, 4, 8]) {
      if (S % (2 * N)) continue;
      const x = model.inputs(3, S, 2);
      for (const kind of model.LAYOUTS)
        for (const causal of [true, false]) {
          const r = model.run(x, N, causal, kind);
          const cf = model.closedForm(kind, S, N, causal);
          assert.deepEqual(model.totals(r), cf.totals, `${kind} S=${S} N=${N} causal=${causal}`);
          assert.equal(model.critical(r), cf.critical, `${kind} S=${S} N=${N} causal=${causal}`);
          const all = model.totals(r).reduce((a, b) => a + b, 0);
          assert.equal(all, causal ? (S * (S + 1)) / 2 : S * S);
        }
    }
  // Contiguous causal chunks: the last rank does 2N - 1 times the first's work as c grows.
  const r = model.run(model.inputs(1, 64, 1), 4, true, "contiguous");
  const t = model.totals(r);
  assert.equal(t[3] / t[0], (3 * 256 + 136) / 136);
});

test("every allowed entry is computed exactly once and no masked entry is computed", () => {
  for (const kind of model.LAYOUTS) {
    const r = model.run(inp, 4, true, kind);
    for (let q = 0; q < fixture.S; q++)
      for (let k = 0; k < fixture.S; k++) {
        if (k > q) assert.equal(r.step[q][k], -1);
        else {
          assert.ok(r.step[q][k] >= 0 && r.step[q][k] < 4);
          // Computed at the step when q's rank holds k's block.
          assert.equal(r.step[q][k], (r.owner[q] - r.owner[k] + 4) % 4);
        }
      }
  }
});

test("render produces the finished figure with disabled controls", () => {
  const html = view.render({ n: 4, layout: "zigzag" });
  assert.match(html, /<figure class="ra"/);
  const controls = html.match(/<(button|input)\b[^>]*>/g);
  assert.ok(controls.length >= 11);
  for (const c of controls) assert.match(c, / disabled/, c);
  assert.match(html, /After all 4 steps/);
  assert.match(html, /both match the closed forms/);
  const mid = view.render({ n: 8, layout: "contiguous", step: 3, causal: "false" });
  assert.match(mid, /3 of 8/);
  assert.match(mid, /5 steps remain/);
  assert.equal(view.ranges([0, 1, 2, 3, 12, 13, 14, 15]), "0–3, 12–15");
  assert.equal(view.ranges([1, 5, 9, 13, 17]), "1, 5, 9, …, 17");
  assert.equal(view.stateFrom({ n: 3, step: 99, row: -4 }).N, 4);
  assert.equal(view.stateFrom({ n: 3, step: 99, row: -4 }).step, 4);
  assert.equal(view.stateFrom({ n: 3, step: 99, row: -4 }).row, 0);
});

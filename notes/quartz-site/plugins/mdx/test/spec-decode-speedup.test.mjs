// Checks the static speculative decoding speedup figure: its formula curves
// against an independent geometric sum, its predicted speedups against the
// pass costs in results.json recomputed here, the numbers the prose quotes,
// and the rendered markup (four charts, a table by batch size, no controls,
// labels inside the viewBox).
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const model = await load("components/spec-decode/model.ts");
const fig = await load("components/spec-decode-speedup/render.ts");
const comp = await load("components/spec-decode-speedup/component.ts");
const R = model.results;

const geometric = (a, g) => {
  let s = 0;
  for (let i = 0; i <= g; i++) s += a ** i;
  return s;
};

// The curves are drawn at quarter steps of γ; the sum is checked at whole γ.
const whole = (pts) => {
  const out = pts.filter((p) => Number.isInteger(p.g));
  assert.equal(out.length, 8);
  return out;
};

test("formula curves are the geometric sum at both acceptance rates", () => {
  for (const d of model.domains)
    for (const t of fig.TEMPS) {
      const key = fig.runKey(d, t);
      const [held, seen] = fig.tokenSeries(d, t);
      for (const p of whole(held.points)) assert.ok(Math.abs(p.y - geometric(R.alpha[key].mean, p.g)) < 1e-9);
      for (const p of whole(seen.points)) assert.ok(Math.abs(p.y - geometric(R.runs[key].gamma["1"].tokens_per_round - 1, p.g)) < 1e-9);
      const ideal = fig.speedSeries(d, t)[0];
      const c = R.costs["1"].draft[0] / R.costs["1"].target[0];
      for (const p of whole(ideal.points)) assert.ok(Math.abs(p.y - geometric(R.runs[key].gamma["1"].tokens_per_round - 1, p.g) / (p.g * c + 1)) < 1e-9);
    }
});

test("predicted speedups divide measured tokens per pass by the measured round cost", () => {
  for (const key of Object.keys(R.runs))
    for (const b of fig.BATCHES) {
      const t = R.costs[b].target;
      const c = R.costs[b].draft[0] / t[0];
      for (const p of fig.predicted(key, b)) {
        const v = t[Math.min(p.g, t.length - 1)] / t[0];
        assert.ok(Math.abs(p.y - R.runs[key].gamma[p.g].tokens_per_round / (p.g * c + v)) < 1e-12, `${key} batch ${b} γ=${p.g}`);
      }
    }
});

test("the numbers the prose quotes", () => {
  const code1 = R.runs.code_T1.gamma["4"];
  assert.equal(code1.tokens_per_round.toFixed(2), "2.25");
  assert.equal(code1.tokens_per_round_se.toFixed(2), "0.05");
  assert.equal(geometric(R.alpha.code_T1.mean, 4).toFixed(2), "2.21");
  assert.equal(R.runs.code_T0.gamma["4"].tokens_per_round.toFixed(2), "2.89");
  assert.equal(geometric(R.alpha.code_T0.mean, 4).toFixed(2), "2.08");
  assert.equal(geometric(0.72, 4).toFixed(2), "2.88");
  // Best measured speedups: 1.17× for greedy code at γ = 2; 1.04× at γ = 1 and 0.53× at γ = 8 at T = 1.
  const best = (key) => Object.entries(R.runs[key].gamma).reduce((a, b) => (b[1].speedup > a[1].speedup ? b : a));
  assert.deepEqual([best("code_T0")[0], best("code_T0")[1].speedup.toFixed(2)], ["2", "1.17"]);
  for (const key of ["code_T1", "prose_T1"]) {
    assert.deepEqual([best(key)[0], best(key)[1].speedup.toFixed(2)], ["1", "1.04"]);
    assert.equal(R.runs[key].gamma["8"].speedup.toFixed(2), "0.53");
  }
  // c falls from 0.23 at batch 1 to 0.12 at batch 64, and the predicted best speedup holds or rises.
  assert.equal(model.measuredCosts("1").c.toFixed(2), "0.23");
  assert.equal(model.measuredCosts("64").c.toFixed(2), "0.12");
  for (const key of Object.keys(R.runs)) {
    const b1 = fig.bestPredicted(key, "1").y;
    for (const b of fig.BATCHES) assert.ok(fig.bestPredicted(key, b).y >= b1 - 0.12, `${key} batch ${b}`);
    assert.ok(fig.bestPredicted(key, "64").y > b1, key);
  }
});

test("the static figure: four charts with every measured point, and one table row per batch size", () => {
  const html = comp.render({});
  assert.equal(comp.tag, "SpecDecodeSpeedup");
  assert.match(html, /^<figure class="sdsp">/);
  assert.doesNotMatch(html, /<button|<input|<select|disabled|NaN|undefined|Infinity/);
  assert.equal((html.match(/<svg /g) ?? []).length, 4);
  const n = R.run_setup.gammas.length;
  // Two texts per chart, one measured point per draft length.
  assert.equal((html.match(/<circle class="sdsp-meas /g) ?? []).length, 4 * 2 * n);
  assert.equal((html.match(/<tr><th scope="row">/g) ?? []).length, fig.BATCHES.length);
  const b1 = fig.bestPredicted("code_T0", "1");
  assert.ok(html.includes(`${b1.y.toFixed(2)}× <span class="sdsp-g">γ = ${b1.g}</span>`));
  // Both columns share each row's y axis.
  const tops = fig.rowTops();
  for (const d of model.domains)
    for (const t of fig.TEMPS) {
      for (const s of fig.tokenSeries(d, t)) for (const p of s.points) assert.ok((p.hi ?? p.y) <= tops.tokens);
      for (const s of fig.speedSeries(d, t)) for (const p of s.points) assert.ok((p.hi ?? p.y) <= tops.speed);
    }
});

test("chart labels stay inside the viewBox and apart", () => {
  for (const t of fig.TEMPS)
    for (const svg of [fig.tokenChart(t), fig.speedChart(t)]) {
      const boxes = texts(svg, { "sdsp-tick": 11, "sdsp-title": 11.5 });
      assert.deepEqual(overflow(boxes, viewBox(svg)), []);
      assert.deepEqual(overlaps(boxes, 1), []);
    }
});

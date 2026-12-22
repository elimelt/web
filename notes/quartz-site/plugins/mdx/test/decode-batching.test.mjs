// The decode batching figure: its TypeScript simulator against the Python
// reference (content/ml/serving-systems/batching-experiments/sim.py) on
// request lists the reference generated, against a closed form for static
// batching under saturation, and its markup.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const model = await load("components/decode-batching/model.ts");
const render = await load("components/decode-batching/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./decode-batching.fixture.json", import.meta.url)));
const cost = { dense: fixture.dense, k: fixture.k };

const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

test("matches the Python reference request by request", () => {
  assert.ok(fixture.cases.length >= 8);
  for (const c of fixture.cases) {
    const reqs = c.reqs.map((r) => [r[0], r[1], r[2]]);
    const run = model.simulate(reqs, cost, c.policy, c.bmax);
    reqs.forEach((_, i) => {
      close(run.first[i], c.first[i], `${c.policy} b${c.bmax} first[${i}]`);
      close(run.finish[i], c.finish[i], `${c.policy} b${c.bmax} finish[${i}]`);
    });
    for (const key of ["busy", "useful", "computed"]) close(run.totals[key], c.totals[key], `${c.policy} ${key}`);
    const m = model.metrics(reqs, cost, c.policy, c.bmax);
    close(m.tokensPerS, c.metrics.tokens_per_s, "tokens/s");
    close(m.meanWaitS, c.metrics.mean_wait_s, "wait");
    close(m.meanTpotS, c.metrics.mean_tpot_s, "tpot");
  }
});

test("continuous batching never computes a finished request; static batching does", () => {
  for (const c of fixture.cases) {
    const m = model.metrics(c.reqs, cost, c.policy, c.bmax);
    if (c.policy === "continuous") close(m.usefulBatch, m.computedBatch, "continuous useful = computed");
    else assert.ok(m.usefulBatch <= m.computedBatch + 1e-12);
    assert.ok(m.computedBatch <= c.bmax + 1e-12);
  }
});

test("a cap of one request makes both policies identical", () => {
  const reqs = model.poisson(0.3, 80, 4);
  const s = model.metrics(reqs, cost, "static", 1);
  const c = model.metrics(reqs, cost, "continuous", 1);
  for (const key of Object.keys(s)) close(s[key], c[key], key);
});

test("static batching under saturation keeps E[d] / E[max of B lengths] of its slots busy", () => {
  // With every request queued at time 0, each static batch holds B requests
  // with independent lengths and lasts as long as the longest. Over many
  // batches the fraction of computed slots doing useful work is
  // E[sum d] / (B E[max d]), weighted by iteration time; with a constant
  // iteration time (k = 0, dense flat) it is exactly E[d] / E[max].
  const flat = { dense: new Array(64).fill(0.05), k: 0 };
  const B = 8;
  const pairs = [];
  for (let i = 0; i < 4000; i++) pairs.push(0, 1 + (i % 200)); // d uniform on 1..200
  // Lengths from the figure's own stream generator, all arriving at time 0.
  const reqs = model.poisson(1, 8 * 3000, 11, pairs).map(([, p, d]) => [0, p, d]);
  const m = model.metrics(reqs, flat, "static", B);
  // E[max of 8 iid uniform on 1..200] = sum_{x=0}^{199} (1 - (x/200)^8)
  let emax = 0;
  for (let x = 0; x < 200; x++) emax += 1 - (x / 200) ** 8;
  const expected = (B * 100.5) / emax;
  assert.ok(Math.abs(m.usefulBatch - expected) / expected < 0.02, `${m.usefulBatch} vs ${expected}`);
  close(m.computedBatch, B, "computed batch");
});

test("the Poisson stream has the requested rate and draws from the trace sample", () => {
  const reqs = model.poisson(0.5, 4000, 3);
  const rate = reqs.length / reqs[reqs.length - 1][0];
  assert.ok(Math.abs(rate - 0.5) / 0.5 < 0.05, `rate ${rate}`);
  for (let i = 1; i < reqs.length; i++) assert.ok(reqs[i][0] >= reqs[i - 1][0]);
  assert.ok(reqs.every((r) => r[2] >= 1 && r[1] >= 1));
});

test("the cost model's step time never falls as the batch grows", () => {
  for (let b = 2; b <= 64; b++) assert.ok(model.stepTime(b, 1000) >= model.stepTime(b - 1, 1000));
  assert.ok(model.stepTime(64, 0) > 3 * model.stepTime(1, 0));
});

test("renders the static figure: both policies at every cap, no controls", () => {
  const html = render.render({ caption: "A caption" });
  assert.match(html, /<figure class="db">/);
  assert.doesNotMatch(html, /<input|<button|disabled|NaN|undefined/);
  assert.equal((html.match(/<rect class="db-pt db-static"/g) || []).length, render.CAPS.length);
  assert.equal((html.match(/<circle class="db-pt db-cont"/g) || []).length, render.CAPS.length);
  assert.equal((html.match(/<polyline class="db-path/g) || []).length, 2);
  assert.match(html, /<figcaption>A caption<\/figcaption>/);
  assert.equal((html.match(/<tr><th scope="row">/g) || []).length, render.CAPS.length);
  // the rates and caps the note quotes are among those drawn
  for (const e of fixture.experiments) if (e.rate !== 0.4) assert.ok([render.HEAVY, render.LIGHT].includes(e.rate) && render.CAPS.includes(e.bmax), `${e.rate} ${e.bmax}`);
});

test("under saturation continuous batching delivers more at every cap above 1, and stays on or below the cost curve", () => {
  const r = render.run();
  render.CAPS.forEach((b, k) => {
    const s = r.static[k].heavy;
    const c = r.continuous[k].heavy;
    if (b === 1) close(s.tokensPerS, c.tokensPerS, "cap 1");
    else assert.ok(c.tokensPerS > s.tokensPerS, `cap ${b}`);
    // no policy beats the cost model's best throughput at its cap
    const best = Math.max(...Array.from({ length: b }, (_, i) => (i + 1) / model.stepTime(i + 1, 0)));
    for (const m of [s, c]) assert.ok(m.tokensPerS <= best + 1e-9, `cap ${b}: ${m.tokensPerS} vs ${best}`);
  });
});

test("durations stay short", () => {
  assert.deepEqual([0.1, 5, 45, 120, 1291, 2632].map(render.dur), ["100 ms", "5.0 s", "45 s", "2.0 min", "22 min", "44 min"]);
});

test("the figure's experiments reproduce the reference's numbers the note quotes", () => {
  assert.ok(fixture.experiments.length >= 4);
  for (const e of fixture.experiments) {
    const m = model.experiment(e.rate, e.bmax, e.policy);
    const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
    for (const [ts, py] of [["tokensPerS", "tokens_per_s"], ["meanWaitS", "mean_wait_s"], ["meanTpotS", "mean_tpot_s"], ["usefulBatch", "useful_batch"], ["computedBatch", "computed_batch"]]) {
      assert.ok(rel(m[ts], e.mean[py]) < 1e-6, `${e.policy} ${e.rate} ${e.bmax} ${ts}: ${m[ts]} vs ${e.mean[py]}`);
    }
  }
});

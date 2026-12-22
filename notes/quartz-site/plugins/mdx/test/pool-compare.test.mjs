// The pool-compare figure against independent references computed in Python by
// content/systems/scheduling/0-foundations/queueing-theory-experiments/pool_reference.py
// (output committed as pool_reference.json): Erlang C from its defining sum,
// M/M/c response-time quantiles by numerical convolution, and a heap-based
// M/G/c simulation for bimodal service; the measured runs against results.json. Also closed forms and the render's
// invariants.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const lab = path.join(here, "../../../../content/systems/scheduling/0-foundations/queueing-theory-experiments");
const ref = JSON.parse(readFileSync(path.join(lab, "pool_reference.json"), "utf8"));
const m = await load("components/pool-compare/model.ts");
const r = await load("components/pool-compare/render.ts");
const data = await load("components/pool-compare/data.ts");

const close = (got, want, rel, msg) => assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${msg}: ${got} vs ${want}`);

test("Erlang C, M/M/c mean and quantiles match the Python reference", () => {
  for (const [k, C] of Object.entries(ref.erlang_c)) {
    const [c, rho] = k.split("/").map(Number);
    close(m.erlangC(c, c * rho), C, 1e-10, `C(${k})`);
    close(m.exactMean("shared", c, rho), ref.mmc_mean[k], 1e-10, `mean ${k}`);
    close(m.exactQuantile("shared", c, rho, 0.99), ref.mmc_p99[k], 1e-7, `p99 ${k}`);
    close(m.exactQuantile("shared", c, rho, 0.5), ref.mmc_p50[k], 1e-7, `p50 ${k}`);
  }
});

test("one shared server is M/M/1, and the fast server is M/M/1 scaled by 1/c", () => {
  for (const rho of [0.2, 0.5, 0.9]) {
    close(m.exactMean("shared", 1, rho), 1 / (1 - rho), 1e-12, "M/M/1 mean");
    close(m.exactQuantile("shared", 1, rho, 0.99), Math.log(100) / (1 - rho), 1e-9, "M/M/1 p99");
    for (const c of [2, 4, 16]) {
      close(m.exactMean("fast", c, rho), 1 / (c * (1 - rho)), 1e-12, "fast mean");
      close(m.exactQuantile("fast", c, rho, 0.99), Math.log(100) / (c * (1 - rho)), 1e-12, "fast p99");
      // the ordering the figure shows for exponential service
      assert.ok(m.exactMean("fast", c, rho) < m.exactMean("shared", c, rho));
      assert.ok(m.exactMean("shared", c, rho) < m.exactMean("separate", c, rho));
    }
  }
});

test("bimodal services have mean 1 and the stated squared coefficient of variation", () => {
  for (const svc of m.SERVICES) {
    let s = 0;
    let s2 = 0;
    const n = 200000;
    for (let i = 0; i < n; i++) {
      const x = svc.draw((i + 0.5) / n);
      s += x;
      s2 += x * x;
    }
    close(s / n, 1, 1e-3, `${svc.key} mean`);
    close(s2 / n - (s / n) ** 2, svc.cv2, 2e-3, `${svc.key} cv2`);
  }
  close(m.serviceFor("bi5").cv2, 4.263, 1e-3, "5% at 10x");
  close(m.serviceFor("bi2").cv2, 11.755, 1e-3, "2% at 25x");
});

test("quickselect returns the k-th order statistic", () => {
  const rand = Math.random;
  for (let t = 0; t < 30; t++) {
    const n = 1 + Math.floor(rand() * 500);
    const xs = Float64Array.from({ length: n }, () => Math.floor(rand() * 20));
    const sorted = Float64Array.from(xs).sort();
    const k = Math.floor(rand() * n);
    assert.equal(m.select(Float64Array.from(xs), k), sorted[k]);
  }
});

test("the simulation matches the exact M/M/c, M/M/1 and Pollaczek-Khinchine results", () => {
  for (const [c, rho] of [[4, 0.5], [16, 0.7], [2, 0.8]]) {
    const runs = [1, 2, 3].map((seed) => m.simulate(m.serviceFor("exp"), c, rho, 300000, seed));
    for (const a of m.ARMS) {
      const avg = (f) => runs.reduce((s, x) => s + f(x[a]), 0) / runs.length;
      close(avg((x) => x.mean), m.exactMean(a, c, rho), 0.04, `${a} mean c=${c} rho=${rho}`);
      close(avg((x) => x.p99), m.exactQuantile(a, c, rho, 0.99), 0.05, `${a} p99 c=${c} rho=${rho}`);
      close(avg((x) => x.waited), m.exactWaitProb(a, c, rho), 0.03, `${a} P(wait) c=${c} rho=${rho}`);
    }
    for (const key of ["bi5", "bi2"]) {
      const svc = m.serviceFor(key);
      const sims = [1, 2, 3].map((seed) => m.simulate(svc, c, rho, 300000, seed));
      for (const a of ["separate", "fast"]) {
        const avg = sims.reduce((s, x) => s + x[a].mean, 0) / sims.length;
        close(avg, m.exactMean(a, c, rho, svc.cv2), 0.06, `${key} ${a} P-K mean c=${c} rho=${rho}`);
        // Poisson arrivals see time averages: P(wait) = rho for any M/G/1 queue.
        const waited = sims.reduce((s, x) => s + x[a].waited, 0) / sims.length;
        assert.ok(Math.abs(waited - rho) < 0.02, `${key} ${a} P(wait) c=${c} rho=${rho}: ${waited}`);
      }
    }
  }
});

test("the shared-queue simulation matches the Python M/G/c simulation", () => {
  for (const [k, want] of Object.entries(ref.mgc_sim)) {
    const [key, c, rho] = k.split("/");
    const svc = m.serviceFor(key);
    const runs = [11, 12, 13, 14].map((seed) => m.simulate(svc, Number(c), Number(rho), 400000, seed).shared);
    const avg = (f) => runs.reduce((s, x) => s + f(x), 0) / runs.length;
    const tol = Number(rho) >= 0.9 ? 0.08 : 0.03;
    close(avg((x) => x.mean), want.mean, tol, `${k} mean`);
    // near saturation the fraction that waits is strongly autocorrelated, so a
    // 1.6-million-job estimate varies by about 0.01 between seed sets
    assert.ok(Math.abs(avg((x) => x.waited) - want.waited) < (Number(rho) >= 0.9 ? 0.015 : 0.005), `${k} waited`);
    if (key === "bi5") close(avg((x) => x.p99), want.p99, Number(rho) >= 0.9 ? 0.1 : 0.03, `${k} p99`);
  }
});

test("the static figure draws one panel per service and statistic, deterministically", () => {
  const html = r.render({});
  assert.equal(html, r.render({}));
  const count = (re, h = html) => (h.match(re) || []).length;
  assert.equal(count(/class="poolq-panel"/g), m.SERVICES.length * r.METRICS.length);
  // one dot per arrangement and load in every panel
  assert.equal(count(/class="poolq-dot /g), m.SERVICES.length * r.METRICS.length * m.ARMS.length * m.LOADS.length);
  // exact lines: three in each mean panel except the bimodal shared queue, three in the exponential p99 panel
  const exp = r.panel(m.serviceFor("exp"), "p99", m.sweep(m.serviceFor("exp"), 4, 1));
  assert.equal(count(/class="poolq-line /g, exp), 3);
  const bi = m.sweep(m.serviceFor("bi2"), 4, 1);
  assert.equal(count(/class="poolq-line /g, r.panel(m.serviceFor("bi2"), "mean", bi)), 2);
  assert.doesNotMatch(r.panel(m.serviceFor("bi2"), "mean", bi), /class="poolq-line poolq-shared"/);
  assert.equal(count(/class="poolq-line /g, r.panel(m.serviceFor("bi2"), "p99", bi)), 0);
  // the panels' dots are the model's own sweep, so the scripts that quote the figure's numbers stay valid
  const svc = m.serviceFor("exp");
  const sw = m.sweep(svc, 4, 1);
  const again = m.simulate(svc, 4, m.LOADS[17], m.JOBS, m.loadSeed(1, 4, 17));
  assert.deepEqual(again, sw[17]);
  // a static figure has no controls, and visible numbers use a true minus sign
  assert.doesNotMatch(html, /<(button|input|select)\b/);
  assert.doesNotMatch(html.replace(/<[^>]*>/g, ""), /-\d/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test("the figure's measured runs are the committed results, and the render shows them", () => {
  const d = data;
  const results = JSON.parse(readFileSync(path.join(lab, "results.json"), "utf8"));
  const keyOf = { exp: "exp", bimodal: "bi5" };
  let count = 0;
  for (const e of results) {
    const load = d.MEASURED[keyOf[e.dist]].find((l) => l.rho === e.rho);
    assert.ok(load, `${e.dist} ${e.rho}`);
    const runs = load.runs[e.mode];
    assert.equal(runs.length, e.R_mean.runs.length);
    runs.forEach((run, i) => {
      close(run.mean, e.R_mean.runs[i], 2e-3, `${e.dist} ${e.rho} ${e.mode} mean ${i}`);
      close(run.p99, e.R_p99.runs[i], 5e-3, `${e.dist} ${e.rho} ${e.mode} p99 ${i}`);
      count++;
    });
  }
  assert.equal(count, 90);
  // exponential: 3 arrangements x 5 runs x 4 loads squares in each of its two panels;
  // bimodal 5% at 10x: 3 x 5 x 2 in each of its two; none for 2% at 25x
  const html = r.render({});
  assert.equal(html.match(/class="poolq-meas /g).length, 2 * 60 + 2 * 30);
  const sw = m.sweep(m.serviceFor("bi2"), 4, 1);
  assert.equal(r.panel(m.serviceFor("bi2"), "mean", sw).match(/class="poolq-meas /g), null);
  assert.equal(r.panel(m.serviceFor("exp"), "mean", sw, 8).match(/class="poolq-meas /g), null);
});

// The load-latency figure's M/G/1 solver against independent references:
// Crommelin's exact M/D/1 distribution and a Lindley-recursion simulation of
// the bimodal service, both computed in Python by
// content/systems/performance/latency-throughput-and-utilization-experiments/mg1_reference.py
// (output committed as mg1_reference.json), plus closed forms and Little's law.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const lab = path.join(here, "../../../../content/systems/performance/latency-throughput-and-utilization-experiments");
const ref = JSON.parse(readFileSync(path.join(lab, "mg1_reference.json"), "utf8"));
const results = JSON.parse(readFileSync(path.join(lab, "results.json"), "utf8"));
const m = await load("components/load-latency/model.ts");
const r = await load("components/load-latency/render.ts");
const data = await load("components/load-latency/data.ts");

const close = (got, want, rel, msg) => assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${msg}: ${got} vs ${want}`);
const QS = [0.5, 0.9, 0.99, 0.999];

test("constant service matches Crommelin's exact M/D/1 percentiles to 0.1%", () => {
  const svc = m.serviceFor("const");
  for (const [rho, byQ] of Object.entries(ref.exact.const)) {
    const got = m.responseQuantiles(svc, Number(rho), QS);
    QS.forEach((q, i) => close(got[i], byQ[String(q)], 1e-3, `M/D/1 rho=${rho} q=${q}`));
  }
});

test("bimodal service matches a 4-million-job Lindley simulation", () => {
  const svc = m.serviceFor("bimodal");
  for (const [rho, byQ] of Object.entries(ref.simulated.bimodal)) {
    const got = m.responseQuantiles(svc, Number(rho), QS);
    // the simulation's own error grows with load and with the percentile
    QS.forEach((q, i) => close(got[i], byQ[String(q)], Number(rho) >= 0.8 && q === 0.999 ? 0.1 : 0.04, `bimodal rho=${rho} q=${q}`));
    close(m.meanResponse(svc, Number(rho)), byQ.mean, Number(rho) >= 0.9 ? 0.1 : 0.03, `bimodal mean rho=${rho}`);
  }
});

test("exponential service gives the M/M/1 exponential response time", () => {
  const svc = m.serviceFor("exp");
  for (const rho of [0.2, 0.5, 0.9, 0.95]) {
    const got = m.responseQuantiles(svc, rho, QS);
    QS.forEach((q, i) => close(got[i], -Math.log(1 - q) / (1 - rho), 1e-12, `M/M/1 rho=${rho} q=${q}`));
    close(m.meanResponse(svc, rho), 1 / (1 - rho), 1e-12, `M/M/1 mean rho=${rho}`);
  }
});

test("the solved distribution integrates to the Pollaczek-Khinchine mean", () => {
  // E[R] = integral of (1 - F_R); approximate with many quantiles.
  for (const key of ["const", "bimodal"]) {
    const svc = m.serviceFor(key);
    for (const rho of [0.3, 0.7, 0.9]) {
      const n = 4000;
      const qs = Array.from({ length: n }, (_, i) => (i + 0.5) / n);
      const t = m.responseQuantiles(svc, rho, qs);
      const mean = t.reduce((a, b) => a + b, 0) / n;
      close(mean, m.meanResponse(svc, rho), 0.01, `${key} mean at rho=${rho}`);
    }
  }
});

test("an atom of the response time gives an exact percentile", () => {
  // At light load most requests find the server idle: R = S exactly.
  assert.equal(m.responseQuantiles(m.serviceFor("const"), 0.3, [0.5])[0], 1);
  assert.equal(m.responseQuantiles(m.serviceFor("bimodal"), 0.3, [0.5])[0], 0.5);
});

test("the figure's data agrees with results.json, and each run's utilization is near its offered load", () => {
  for (const key of ["const", "exp", "bimodal"]) {
    const loads = data.MEASURED[key];
    assert.equal(loads.length, 11, `${key} loads`);
    for (const l of loads) {
      assert.equal(l.runs.length, 3, `${key} rho=${l.rho} runs`);
      const raw = results.sweep[key].filter((x) => x.rho === l.rho);
      l.runs.forEach((run, i) => {
        close(run.p99, raw[i].p99, 5e-3, `${key} rho=${l.rho} p99`);
        close(run.u, raw[i].u, 5e-3, `${key} rho=${l.rho} u`);
        // measured utilization = offered load + per-request overhead and
        // preemption (about 2%) + the Poisson count's sampling error
        assert.ok(run.u - l.rho > -0.03 && run.u - l.rho < 0.06, `${key} rho=${l.rho} u=${run.u}`);
      });
    }
  }
});

test("render draws one panel per distribution and statistic, each with every run and the model", () => {
  const html = r.render({});
  assert.equal((html.match(/<svg /g) || []).length, 6);
  assert.equal((html.match(/class="ll-pt"/g) || []).length, 6 * 33);
  assert.equal((html.match(/class="ll-model"/g) || []).length, 6);
  assert.ok(!/NaN|undefined|Infinity/.test(html));
  assert.doesNotMatch(html, /<button|<input|disabled/);
  // panels appear row by row: constant, exponential, bimodal; p50 then p99
  const labels = [...html.matchAll(/aria-label="(p\d+) response time against offered load for (\w+) service/g)].map((x) => `${x[2]}/${x[1]}`);
  assert.deepEqual(labels, ["constant/p50", "constant/p99", "exponential/p50", "exponential/p99", "bimodal/p50", "bimodal/p99"]);
  assert.match(html, /C<sub>s<\/sub><sup>2<\/sup> = 2\.25/);
  assert.match(html, /C<sub>s<\/sub><sup>2<\/sup> = 0</);
  // other selections through props
  const one = r.render({ dists: "exp", stats: "mean,p999,bogus" });
  assert.equal((one.match(/<svg /g) || []).length, 2);
  assert.match(one, /--ll-cols: 2/);
});

test("each panel's dots sit where the recorded runs put them and the model curve follows predict()", () => {
  const svc = m.serviceFor("exp");
  const stat = m.statFor("p99");
  const svg = r.panel(svc, stat);
  const { top } = r.yTopFor(svc, stat);
  const ys = [...svg.matchAll(/class="ll-pt" cx="[\d.]+" cy="([\d.]+)"/g)].map((x) => Number(x[1]));
  const want = data.MEASURED.exp.flatMap((l) => l.runs.map((run) => 12 + (1 - run.p99 / top) * 158));
  ys.forEach((y, i) => assert.ok(Math.abs(y - want[i]) < 0.06, `dot ${i}`));
  // The curve's first point is the prediction at rho = 0.01.
  const first = svg.match(/class="ll-model" d="M([\d.]+) ([\d.]+)/);
  assert.ok(Math.abs(Number(first[2]) - (12 + (1 - r.predict(svc, stat, 0.01) / top) * 158)) < 0.06);
  assert.ok(top >= Math.max(...data.MEASURED.exp.flatMap((l) => l.runs.map((x) => x.p99))));
});

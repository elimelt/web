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

test("render produces a finished figure with disabled controls for every selection", () => {
  for (const dist of ["const", "exp", "bimodal"]) {
    for (const stat of ["p50", "p99", "p999", "mean"]) {
      const html = r.render({ dist, stat });
      assert.match(html, /<svg viewBox="0 0 640 \d+"/);
      assert.ok(!/NaN|undefined|Infinity/.test(html), `${dist}/${stat} has no NaN`);
      assert.equal((html.match(/class="ll-pt"/g) || []).length, 33, `${dist}/${stat} dots`);
      assert.ok((html.match(/ disabled/g) || []).length >= 8);
      assert.match(html, /M\/G\/1 predicts \d/);
    }
  }
});

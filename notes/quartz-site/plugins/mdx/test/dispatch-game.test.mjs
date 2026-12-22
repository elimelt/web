// The dispatch game's queueing engine against independent references: the
// Erlang C values, M/M/c means and p99s and the M/G/c simulation means that
// pool_reference.py (beside the queueing note) computed in Python; the M/M/1
// and Pollaczek-Khinchine means for random dispatch; the known identity that
// least-work-left dispatch gives exactly the shared queue's response times;
// and agreement between the game's step-by-step engine and the fast one.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/dispatch-game/model.ts");
const r = await load("components/dispatch-game/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(readFileSync(path.join(here, "../../../../content/systems/scheduling/0-foundations/queueing-theory-experiments/pool_reference.json"), "utf8"));

const close = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * want, `${what}: ${got} vs ${want}`);

test("Erlang C matches the Python reference", () => {
  for (const [k, v] of Object.entries(ref.erlang_c)) {
    const [c, rho] = k.split("/").map(Number);
    close(m.erlangC(c, c * rho), v, 1e-9, k);
    close(m.mmcMean(c, rho), ref.mmc_mean[k], 1e-9, k);
  }
});

test("the shared queue on a long exponential trace matches M/M/4 mean and p99", () => {
  for (const rho of [0.5, 0.7, 0.9]) {
    const tr = m.makeTrace(1_000_000, rho, m.DISTS.exp, 11);
    const R = m.runShared(tr);
    const k = `4/${rho}`;
    close(m.mean(R), ref.mmc_mean[k], 0.03, `mean ${k}`);
    close(m.quantile(R, 0.99), ref.mmc_p99[k], 0.04, `p99 ${k}`);
  }
});

test("the shared queue with 5% of jobs 10x longer matches the Python M/G/4 simulation", () => {
  for (const rho of [0.5, 0.9]) {
    const tr = m.makeTrace(2_000_000, rho, m.DISTS.bi5, 5);
    const R = m.runShared(tr);
    close(m.mean(R), ref.mgc_sim[`bi5/4/${rho}`].mean, rho === 0.9 ? 0.06 : 0.02, `bi5 ${rho}`);
  }
});

test("random dispatch gives four M/G/1 queues (M/M/1 and Pollaczek-Khinchine means)", () => {
  const p = 0.05;
  const long = 10;
  const short = (1 - p * long) / (1 - p);
  const cv2 = p * long * long + (1 - p) * short * short - 1;
  for (const [key, c2] of [
    ["exp", 1],
    ["bi5", cv2],
  ]) {
    for (const rho of [0.5, 0.7]) {
      const R = m.runPolicy(m.makeTrace(1_000_000, rho, m.DISTS[key], 3), m.POLICIES.random.pick);
      close(m.mean(R), 1 + (rho / (1 - rho)) * ((1 + c2) / 2), 0.04, `${key} ${rho}`);
    }
  }
});

test("least work left gives exactly the shared queue's response times", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const tr = m.makeTrace(500, seed % 2 ? 0.9 : 0.7, seed % 3 ? m.DISTS.bi5 : m.DISTS.exp, seed);
    const a = m.runPolicy(tr, m.POLICIES.lwl.pick);
    const b = m.runShared(tr);
    a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-9, `seed ${seed} job ${i}`));
  }
});

test("pooling: averaged over 400 games, shared < shortest queue < round robin and random", () => {
  const tot = { shared: 0, jsq: 0, rr: 0, random: 0 };
  for (let seed = 1; seed <= 400; seed++) {
    const tr = m.makeTrace(m.JOBS, 0.9, m.DISTS.bi5, seed);
    tot.shared += m.mean(m.runShared(tr));
    for (const k of ["jsq", "rr", "random"]) tot[k] += m.mean(m.runPolicy(tr, m.POLICIES[k].pick));
  }
  assert.ok(tot.shared < tot.jsq && tot.jsq < tot.rr && tot.jsq < tot.random, JSON.stringify(tot));
});

test("the game's step-by-step engine agrees with the fast engine for every policy", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const tr = m.makeTrace(m.JOBS, 0.9, seed % 2 ? m.DISTS.bi5 : m.DISTS.exp, seed);
    for (const [key, p] of Object.entries(m.POLICIES)) {
      const choices = [];
      for (let i = 0; i < m.JOBS; i++) {
        const assigned = m.runChoices(tr, choices);
        const v = m.viewAt(assigned, tr.arrivals[i]);
        choices.push(p.pick({ ...v, index: i, coin: tr.coin[i] }));
      }
      const game = m.runChoices(tr, choices).map((a, i) => a.finish - tr.arrivals[i]);
      const fast = m.runPolicy(tr, p.pick);
      game.forEach((x, i) => assert.ok(Math.abs(x - fast[i]) < 1e-9, `${key} seed ${seed} job ${i}`));
    }
  }
});

test("render returns the first arrival at four idle servers with every control disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="dg" data-service="bi5" data-load="0.9" data-seed="7">/);
  assert.equal((html.match(/name="server"/g) || []).length, 4);
  assert.match(html, /Job <strong>1<\/strong> of 40/);
  assert.ok(!/<(input|button|select)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(r.render({ service: "exp", load: 0.7 }), /data-service="exp" data-load="0.7"/);
});

// StaleBoard: the in-page simulation of the supermarket model with a
// periodically refreshed load board, checked against
//   - the fixed point of the fresh-information supermarket model (closed form),
//   - an independent implementation (the Go simulator in
//     load-balancing-experiments/sim, results in stale-board.fixture.json),
//   - conservation and common-random-number properties.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { load } from "./load.mjs";

const m = await load("components/stale-board/model.ts");
const r = await load("components/stale-board/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./stale-board.fixture.json", import.meta.url)));

test("fresh information matches the supermarket fixed point", () => {
  for (const rho of [0.5, 0.9]) {
    const [rand, two] = m.batch({ n: 100, rho, T: 0 }, 100000, 10000, 5, ["random", "two"]);
    assert.ok(Math.abs(rand.mean - 1 / (1 - rho)) / (1 / (1 - rho)) < 0.06, `random rho=${rho}: ${rand.mean}`);
    const lim = m.freshLimit(rho, 2);
    assert.ok(Math.abs(two.mean - lim) / lim < 0.05, `two rho=${rho}: ${two.mean} vs ${lim}`);
  }
  // closed form values from Mitzenmacher (2001): d=2, rho=0.9 gives about 2.61
  assert.ok(Math.abs(m.freshLimit(0.9, 2) - 2.614) < 0.001);
  assert.ok(Math.abs(m.freshLimit(0.5, 1) - 2) < 1e-12);
});

test("stale board matches the Go simulator", () => {
  const settings = [...new Set(fixture.rows.map((x) => `${x.rho}|${x.T}`))];
  for (const key of settings) {
    const [rho, T] = key.split("|").map(Number);
    const got = m.batch({ n: 100, rho, T }, 100000, 10000, 3);
    for (const g of got) {
      const ref = fixture.rows.find((x) => x.rho === rho && x.T === T && x.policy === g.policy);
      // Two policies converge slowly at load 0.9: M/M/1 (random), and the herding
      // cycles of shortest-on-board, whose run-to-run spread in the Go results is
      // 23.3 to 25.3 at T = 10 (a 1.6M-job Go run gives 23.1, a Python port 22.7).
      const tol = g.policy === "random" ? 0.15 : g.policy === "shortest" ? 0.12 : 0.05;
      assert.ok(Math.abs(g.mean - ref.mean) / ref.mean < tol, `${g.policy} rho=${rho} T=${T}: page ${g.mean.toFixed(3)} vs Go ${ref.mean}`);
    }
  }
});

test("herding: with a stale board, shortest-on-board loses to two choices at high load", () => {
  const [rand, two, shortest] = m.batch({ n: 10, rho: 0.9, T: 5 }, 30000, 3000, 2);
  assert.ok(two.mean < rand.mean && shortest.mean > two.mean, JSON.stringify({ rand, two, shortest }));
  const fresh = m.batch({ n: 10, rho: 0.9, T: 0 }, 30000, 3000, 2);
  assert.ok(fresh[2].mean < fresh[1].mean, "with a current board, shortest queue is best");
});

test("every counted job completes, and random dispatch ignores the board", () => {
  const a = m.batch({ n: 10, rho: 0.8, T: 0 }, 5000, 500, 9);
  const b = m.batch({ n: 10, rho: 0.8, T: 10 }, 5000, 500, 9);
  for (const x of [...a, ...b]) assert.equal(x.jobs, 5000);
  // same seed, same arrivals and sizes, same random choices: identical
  assert.equal(a[0].mean, b[0].mean);
});

test("live run: the board changes only at refreshes", () => {
  const run = new m.Run({ n: 10, rho: 0.9, T: 2 }, 4);
  run.advance(6.5); // last refresh at t = 6
  assert.ok(Math.abs(run.boardAge() - 0.5) < 1e-9, `age ${run.boardAge()}`);
  const snap = run.servers.map((s) => s.board.slice());
  run.advance(7.99);
  run.servers.forEach((s, k) => assert.deepEqual(s.board, snap[k], "no refresh between 6 and 8"));
  run.advance(8 + 1e-9);
  // just after the refresh at t = 8 the board equals the live queue lengths unless an event fell in the last 1e-9
  const live = run.servers[0].arrive.map((q) => q.length);
  assert.deepEqual(run.servers[0].board, live);
  // the step button places exactly one request
  const before = run.arrivals;
  run.advance(Infinity, before + 1);
  assert.equal(run.arrivals, before + 1);
});

test("render: controls disabled, two copies independent", () => {
  const html = r.render({ T: 5, rho: 0.9 });
  assert.match(html, /<figure class="sb" data-t="5" data-rho="0.9">/);
  assert.ok(!/<(input|button)(?![^>]*disabled)[^>]*>/.test(html), "every control rendered disabled");
  assert.match(html, /every 5 service times/);
  const other = r.render({});
  assert.match(other, /data-t="2"/);
  assert.equal(r.render({ T: 7 }).includes('data-t="2"'), true, "unknown preset falls back");
  assert.ok(!html.includes(' id="'), "no page-global ids");
});

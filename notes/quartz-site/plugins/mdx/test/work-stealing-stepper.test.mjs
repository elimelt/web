// Checks the work-stealing stepper's simulator against ws_sim.py, a separate
// Python implementation (fixtures written by
// content/systems/scheduling/2-parallel-and-multiprocessor/work-stealing-lab/ws_sim.py),
// against the closed forms for the fib(n) DAG, and against the accounting
// identity and lower bounds of Blumofe and Leiserson (1999).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const lab = "../../../../content/systems/scheduling/2-parallel-and-multiprocessor/work-stealing-lab";
const fixtures = JSON.parse(readFileSync(path.join(here, lab, "ws-sim-fixtures.json"), "utf8"));
const model = await load("components/work-stealing-stepper/model.ts");
const view = await load("components/work-stealing-stepper/render.ts");

const code = (c) => (c.kind === "work" ? "w" : c.kind === "stole" ? "s" : ".");

test("every tick, cell and deque matches ws_sim.py", () => {
  assert.ok(fixtures.length >= 100);
  let traced = 0;
  for (const f of fixtures) {
    const r = model.simulate(f.n, f.P, f.seed);
    const tag = `n=${f.n} P=${f.P} seed=${f.seed}`;
    for (const key of ["T", "work", "attempts", "steals"]) assert.equal(r[key], f[key], `${tag} ${key}`);
    assert.equal(r.peakDeque, f.peak_deque, `${tag} peak deque`);
    if (f.cells) {
      traced++;
      assert.deepEqual(r.ticks.map((t) => t.cells.map(code).join("")), f.cells, tag);
      assert.deepEqual(r.ticks.map((t) => t.deques), f.deques, tag);
    }
  }
  assert.ok(traced >= 50);
});

test("work equals the closed form T1 = 3F(n+1) - 2, and P = 1 runs T1 ticks with no steals", () => {
  const F = [0, 1];
  for (let i = 2; i < 20; i++) F.push(F[i - 1] + F[i - 2]);
  for (let n = 1; n <= 12; n++) {
    const { T1, Tinf } = model.dagSize(n);
    assert.equal(T1, 3 * F[n + 1] - 2);
    assert.equal(Tinf, 2 * n - 1);
    const r = model.simulate(n, 1, 3);
    assert.equal(r.T, T1);
    assert.equal(r.steals, 0);
    assert.equal(r.attempts, 0);
  }
});

test("P T = T1 + attempts, T is at least max(T1/P, T_inf), and the run order respects the DAG", () => {
  for (let n = 1; n <= 12; n++)
    for (let P = 1; P <= 8; P++)
      for (const seed of [1, 2, 99]) {
        const r = model.simulate(n, P, seed);
        const { T1, Tinf } = model.dagSize(n);
        assert.equal(r.work, T1);
        assert.equal(P * r.T, T1 + r.attempts);
        assert.ok(r.T >= Math.max(T1 / P, Tinf));
        assert.ok(r.steals <= r.attempts);
        // Each fib(k) node and each join(k) runs as often as the DAG holds it.
        const count = new Map();
        for (const t of r.ticks) for (const c of t.cells) if (c.kind === "work") count.set(c.label, (count.get(c.label) ?? 0) + 1);
        const calls = (k) => (k < 2 ? 1 : 1 + calls(k - 1) + calls(k - 2));
        const callsOf = (m, k) => (m === k ? 1 : m < k || m < 2 ? 0 : callsOf(m - 1, k) + callsOf(m - 2, k));
        for (let k = 0; k <= n; k++) {
          assert.equal(count.get(`fib(${k})`) ?? 0, callsOf(n, k), `fib(${k}) n=${n}`);
          assert.equal(count.get(`join(${k})`) ?? 0, k >= 2 ? callsOf(n, k) : 0);
        }
        assert.equal(calls(n) + (calls(n) - 1) / 2, T1);
        // A stolen task is the victim's oldest entry: the largest k in its deque.
        // (Checked when the victim acts after the thief in the tick, so its
        // deque is as the last tick left it, less earlier steals this tick.)
        for (let i = 1; i < r.ticks.length; i++) {
          const taken = new Map();
          r.ticks[i].cells.forEach((c, w) => {
            if (c.kind !== "stole") return;
            const j = taken.get(c.victim) ?? 0;
            taken.set(c.victim, j + 1);
            if (c.victim > w) assert.equal(c.k, r.ticks[i - 1].deques[c.victim][j]);
          });
        }
      }
});

test("render shows the finished run with controls disabled, and clamps its attributes", () => {
  const html = view.render({ n: 6, workers: 3, seed: 5 });
  assert.match(html, /<figure class="wss"/);
  assert.match(html, /disabled/);
  const r = model.simulate(6, 3, 5);
  assert.ok(html.includes(`${3 * r.T}`));
  assert.ok(html.includes(`${r.attempts}`));
  // Clamping of out-of-range attributes.
  const s = view.stateFrom({ n: 99, workers: 0, seed: -3 });
  assert.ok(s.n <= 10 && s.P >= 1 && s.seed >= 1);
});

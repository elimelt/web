// Checks the count-to-infinity figure against an independent Python
// implementation of the same synchronous RIP rounds
// (content/systems/networks/3-network/routing-experiments/dvsync.py, whose
// runs figure_reference.py writes to figure_fixtures.json), plus properties
// any correct run must have: it ends at the shortest hop counts of the graph
// without the failed link, with 16 for unreachable routers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/dv-count/model.ts");
const r = await load("components/dv-count/render.ts");
const fixtures = JSON.parse(
  readFileSync(new URL("../../../../content/systems/networks/3-network/routing-experiments/figure_fixtures.json", import.meta.url), "utf8"),
);

const toGraph = (c) => ({ adj: c.adj, dest: c.dest, cut: c.cut });

function hopsWithout(adj, dest, [a, b]) {
  const dist = adj.map(() => m.INF);
  dist[dest] = 0;
  const q = [dest];
  for (let i = 0; i < q.length; i++) {
    const u = q[i];
    for (const w of adj[u]) {
      if ((u === a && w === b) || (u === b && w === a)) continue;
      if (dist[w] === m.INF) {
        dist[w] = Math.min(dist[u] + 1, m.INF);
        q.push(w);
      }
    }
  }
  return dist;
}

test("fixtures cover every preset and rule, and many random graphs", () => {
  assert.equal(fixtures.inf, m.INF);
  assert.ok(fixtures.cases.length >= 400);
  for (const p of m.PRESETS) {
    for (const rule of ["none", "split", "poison"]) {
      assert.ok(fixtures.cases.some((c) => c.preset === p.id && c.rule === rule));
    }
  }
});

test("every round matches the Python reference", () => {
  for (const [i, c] of fixtures.cases.entries()) {
    const run = m.run(toGraph(c), c.rule);
    // the model keeps the pre-failure state at index 0; the reference starts just after the cut
    assert.equal(run.states.length - 1, c.states.length, `case ${i}: number of states`);
    c.states.forEach(([metric, hop], k) => {
      assert.deepEqual(run.states[k + 1].metric, metric, `case ${i} round ${k} metrics`);
      assert.deepEqual(run.states[k + 1].hop, hop, `case ${i} round ${k} next hops`);
    });
    assert.equal(run.rounds, c.states.length - 1, `case ${i}: rounds`);
  }
});

test("every run ends at the shortest hop counts of the surviving graph", () => {
  for (const [i, c] of fixtures.cases.entries()) {
    const run = m.run(toGraph(c), c.rule);
    const final = run.states[run.states.length - 1].metric;
    assert.deepEqual(final, hopsWithout(c.adj, c.dest, c.cut), `case ${i}`);
  }
});

test("the presets show what the note says", () => {
  const chain = m.preset("chain");
  const loop = m.preset("loop");
  // chain: no rule counts to 16; either rule settles as soon as the news has
  // crossed the chain (two rounds from C to A)
  assert.ok(m.run(chain.graph, "none").rounds >= 10);
  assert.equal(m.run(chain.graph, "split").rounds, 2);
  assert.equal(m.run(chain.graph, "poison").rounds, 2);
  // loop: neither rule prevents counting around the three-router cycle
  for (const rule of ["none", "split", "poison"]) {
    const run = m.run(loop.graph, rule);
    assert.ok(run.rounds >= 10, rule);
    assert.ok(run.states.some((s) => m.loopAt(loop.graph, s).length > 0), rule);
  }
});

test("the build-time markup renders both presets with disabled controls", () => {
  for (const preset of ["chain", "loop"]) {
    const html = r.render({ preset });
    assert.match(html, /<figure class="dv"/);
    assert.ok(!/<button(?![^>]*disabled)/.test(html), "every button is disabled at build time");
    assert.match(html, /Step forward to fail/);
    assert.match(html, /class="dv-ghost"/);
  }
  const s = r.initialState({ preset: "loop", rule: "split" });
  s.step = s.run.states.length - 1;
  assert.match(r.narration(s), /Settled after/);
  r.setRule(s, "poison");
  assert.equal(s.rule, "poison");
  assert.ok(s.step <= s.run.states.length - 1);
});

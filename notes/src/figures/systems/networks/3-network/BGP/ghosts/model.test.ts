import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { clique, hunt, simulate } from "./model.ts";
import { END, FEWEST, MOST, RUNS, need, rowsHtml, scoreHtml } from "./render.ts";

const at = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../../content/systems/networks/3-network/BGP-experiments/${name}`, import.meta.url), "utf8"));

test("every event of 64 runs matches the Python simulator", () => {
  const { cases } = at("figure_fixtures.json");
  assert.ok(cases.length >= 60);
  for (const c of cases) {
    const run = simulate(c.topo, c.policy, c.event, c.mrai, c.seed);
    const events = run.steps.slice(2);
    assert.equal(events.length, c.steps.length);
    c.steps.forEach(([kind, t, from, to, route, best, sent]: [string, number, number, number, number[] | null, number[] | null, number], k: number) => {
      const s = events[k];
      assert.equal(s.kind, kind === "m" ? "msg" : "timer");
      assert.ok(Math.abs(s.snap.t - t) < 1e-9);
      assert.deepEqual([s.from, s.to, s.route, s.snap.sent], [from, to, route, sent]);
      if (kind === "m") assert.deepEqual(s.snap.best[c.topo.nodes.indexOf(to)], best);
    });
    assert.deepEqual(run.steps.at(-1)!.snap.best, c.final);
    assert.equal(run.sent, c.sent);
  }
});

test("everybody gives up in the end, never on a path through itself", () => {
  for (let others = FEWEST; others <= MOST; others++) {
    for (let seed = 1; seed <= RUNS; seed++) {
      const h = hunt(others, false, seed);
      assert.ok(h.settle < END, `${others} ${seed} ${h.settle}`);
      for (const { net, beliefs } of h.lanes) {
        assert.equal(beliefs.at(-1)!.via, null);
        for (const { via } of beliefs) if (via) assert.ok(!via.includes(net) && new Set(via).size === via.length);
      }
    }
  }
});

test("under the rule for peers one message each is enough", () => {
  for (let others = FEWEST; others <= MOST; others++) {
    for (let seed = 1; seed <= RUNS; seed++) {
      const h = hunt(others, true, seed);
      assert.equal(h.messages, others);
      for (const { beliefs } of h.lanes) assert.deepEqual(beliefs.map((b) => b.via), [[], null]);
    }
  }
  const real = at("results/v4-clique5-gr.json");
  for (const r of real.runs) assert.equal(r.down.updates, 4, "GoBGP");
});

test("the medians in the text and table", () => {
  const median = (xs: number[]) => xs.sort((a, b) => a - b).at(xs.length / 2)! / 2 + xs[xs.length / 2 - 1] / 2;
  const rows = at("sim_summary.json");
  for (const n of [4, 5, 6, 7, 8]) {
    const runs = Array.from({ length: 20 }, (_, i) => simulate(clique(n), "plain", "withdraw", 0, i + 1));
    const row = rows.find((r: Record<string, unknown>) => r.topo === `clique${n}` && r.event === "withdraw" && r.mrai === 0);
    assert.equal(median(runs.map((r) => r.sent)), row.updates.median);
  }
  const run = hunt(4, false, 1);
  assert.equal(run.messages, 41);
  // From 22 to 29 ms networks 1 and 2 each go through the other.
  const holds = (net: number, ms: number) => run.lanes[net - 1].beliefs.find((b) => b.from * 1000 <= ms && ms < b.to * 1000)!.via;
  for (const ms of [22.5, 25, 28]) assert.deepEqual([holds(1, ms)![0], holds(2, ms)![0]], [2, 1]);
  // At 42 ms network 2 has nothing left and says so; 1 goes on to two paths through 2.
  assert.equal(holds(2, 42), null);
  assert.deepEqual(holds(1, 43), [3, 2]);
  assert.deepEqual(holds(1, 47), [4, 3, 2]);
  assert.equal(holds(2, 47), null);
  assert.equal(holds(1, 12)!.length, 0);
  assert.deepEqual(holds(1, 14), [2]);
});

test("no label is wider than its box, and gaps are named", () => {
  for (let n = FEWEST; n <= MOST; n++) for (let seed = 1; seed <= RUNS; seed++) {
    const html = rowsHtml(hunt(n, false, seed));
    for (const [, width, cls, text] of html.matchAll(/width:([\d.]+)%"><i( class="bg-roomy")?>([^<]+)</g)) {
      assert.ok((Number(width) / 100) * (cls ? 576 : 300) >= need(text) - 0.1, `${n} ${seed} ${text}`);
    }
  }
  assert.match(rowsHtml(hunt(4, false, 1)), /bg-none"[^>]*><i[^>]*>none</);
});

test("markup holds no holes", () => {
  for (const rule of [false, true]) for (let n = FEWEST; n <= MOST; n++) assert.doesNotMatch(rowsHtml(hunt(n, rule, 3)) + scoreHtml(hunt(n, rule, 3), 3), /undefined|NaN|null|Infinity/);
});

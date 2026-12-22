// Checks the NoC deadlock figure: cycle detection against a brute-force
// search, Dally and Seitz's condition on random route sets (XY routes are
// always acyclic and never deadlock), that every simulated deadlock sits on
// a dependency cycle whose channels its packets hold, and the zero-load
// timing of a lone packet against the closed form H + L - 1.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/noc-deadlock/model.ts");
const { render } = await load("components/noc-deadlock/component.ts");
const { mulberry32 } = await load("shared/random.ts");
const N = m.K * m.K;

/** A random walk of up to maxHops hops that keeps the route valid. */
function randomRoute(r, maxHops) {
  const route = [Math.floor(r() * N)];
  const hops = 1 + Math.floor(r() * maxHops);
  for (let h = 0; h < hops; h++) {
    const options = m.neighbors(route.at(-1)).filter((b) => !m.extendError(route, b));
    if (!options.length) break;
    route.push(options[Math.floor(r() * options.length)]);
  }
  return route.length >= 2 ? route : [route[0], m.neighbors(route[0])[0]];
}

function randomXY(r) {
  const a = Math.floor(r() * N);
  let b = Math.floor(r() * N);
  if (b === a) b = (a + 1 + Math.floor(r() * (N - 1))) % N;
  return m.xyRoute(a, b);
}

/** Brute force: is there a path from u back to u through edges restricted to the allowed nodes? */
function reaches(edges, from, to, allowed = null) {
  const seen = new Set([from]);
  const stack = [from];
  while (stack.length) {
    const u = stack.pop();
    for (const [a, b] of edges) {
      if (a !== u || (allowed && !allowed.has(b))) continue;
      if (b === to) return true;
      if (!seen.has(b)) {
        seen.add(b);
        stack.push(b);
      }
    }
  }
  return false;
}
const hasCycleBrute = (g, allowed = null) => g.nodes.some((c) => (!allowed || allowed.has(c)) && reaches(g.edges, c, c, allowed));

const sets = [];
for (let seed = 1; sets.length < 600; seed++) {
  const r = mulberry32(seed);
  const n = 1 + Math.floor(r() * m.MAX_ROUTES);
  sets.push(Array.from({ length: n }, () => randomRoute(r, 7)));
}

test("random routes are valid and some of their graphs have cycles", () => {
  for (const routes of sets) for (const route of routes) assert.ok(m.valid(route), route.join());
  const cyclic = sets.filter((rs) => m.cycleEdges(m.cdg(rs)).length).length;
  assert.ok(cyclic >= 30 && cyclic < sets.length, `${cyclic} cyclic`);
});

test("cycle edges are exactly the edges whose head reaches back to their tail", () => {
  for (const routes of sets) {
    const g = m.cdg(routes);
    const hot = new Set(m.cycleEdges(g).map(([a, b]) => `${a},${b}`));
    for (const [a, b] of g.edges) assert.equal(hot.has(`${a},${b}`), reaches(g.edges, b, a), `${a}->${b}`);
    assert.equal(hot.size > 0, hasCycleBrute(g));
  }
});

test("dependency edges join consecutive channels through a shared router", () => {
  for (const routes of sets.slice(0, 100)) for (const [a, b] of m.cdg(routes).edges) assert.equal(m.chTo(a), m.chFrom(b));
});

test("XY route sets give an acyclic graph and are always delivered", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const r = mulberry32(seed * 7);
    const routes = Array.from({ length: 1 + Math.floor(r() * m.MAX_ROUTES) }, () => randomXY(r));
    assert.ok(routes.every(m.isXY));
    assert.equal(m.cycleEdges(m.cdg(routes)).length, 0);
    const run = m.simulate(routes);
    assert.equal(run.deadlock, -1);
    assert.ok(run.done >= 0);
  }
});

test("a deadlock happens only on a dependency cycle whose channels are all held, and nothing moves after it", () => {
  let deadlocks = 0;
  for (const routes of sets) {
    const g = m.cdg(routes);
    const run = m.simulate(routes);
    if (run.deadlock < 0) {
      assert.ok(run.done >= 0, "every run ends");
      continue;
    }
    deadlocks++;
    assert.ok(m.cycleEdges(g).length > 0, "deadlock without a cycle");
    const last = run.states.at(-1);
    const holding = new Set(m.held(routes, last).keys());
    assert.ok(hasCycleBrute(g, holding), "no cycle among the held channels");
    for (const row of run.moved.slice(run.deadlock)) assert.ok(row.every((x) => !x));
    assert.equal(run.moved.length, run.deadlock + m.FROZEN + 1);
  }
  assert.ok(deadlocks >= 10, `${deadlocks} deadlocks`);
});

test("flits never share a channel and each packet's flits stay in order and contiguous", () => {
  for (const routes of sets.slice(0, 200)) {
    const run = m.simulate(routes);
    for (const st of run.states) {
      const seen = new Set();
      st.pos.forEach((fs, p) => {
        const len = m.channels(routes[p]).length;
        for (let f = 0; f < fs.length; f++) {
          if (f) assert.ok(fs[f] <= fs[f - 1]);
          if (fs[f] >= 0 && fs[f] < len) {
            assert.ok(!seen.has(m.channels(routes[p])[fs[f]]));
            seen.add(m.channels(routes[p])[fs[f]]);
            if (f && fs[f - 1] < len) assert.equal(fs[f - 1], fs[f] + 1);
          }
        }
      });
    }
  }
});

test("a lone packet of L flits over H hops is delivered in cycle H + L - 1", () => {
  for (let seed = 1; seed <= 100; seed++) {
    const route = randomRoute(mulberry32(seed), 9);
    const H = route.length - 1;
    assert.equal(m.simulate([route]).done, H + m.LEN - 1);
  }
});

test("the opening routes deadlock, and in XY order they are delivered", () => {
  const run = m.simulate(m.CYCLE);
  assert.equal(run.deadlock, 2);
  assert.equal(m.cycleEdges(m.cdg(m.CYCLE)).length, 4);
  const xy = m.CYCLE.map((r) => m.xyRoute(r[0], r.at(-1)));
  assert.ok(m.simulate(xy).done > 0);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render({});
  assert.match(html, /^<figure class="noc-deadlock">/);
  assert.equal((html.match(/class="noc-deadlock-router/g) ?? []).length, 16);
  for (const b of html.match(/<button[^>]*>/g)) assert.match(b, /disabled/);
  assert.match(html, /deadlock in cycle 2/);
  assert.equal((html.match(/noc-deadlock-dep noc-deadlock-cyc/g) ?? []).length, 4);
});

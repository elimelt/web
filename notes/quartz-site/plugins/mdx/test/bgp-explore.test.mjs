// Checks the BGP path-exploration figure against an independent Python
// simulator (content/systems/networks/3-network/BGP-experiments/bgpsim.py,
// whose runs figure_reference.py writes to figure_fixtures.json), event by
// event, plus properties any correct run must have: after a withdrawal no AS
// keeps a route; after an announcement every path is a real, loop-free path
// to the origin, every Gao-Rexford path is valley-free, and each AS ends on
// the route class and length that a static computation of the Gao-Rexford
// stable state gives.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/bgp-explore/model.ts");
const r = await load("components/bgp-explore/render.ts");
const fixtures = JSON.parse(
  readFileSync(new URL("../../../../content/systems/networks/3-network/BGP-experiments/figure_fixtures.json", import.meta.url), "utf8"),
);

const close = (a, b) => Math.abs(a - b) < 1e-9;

test("mulberry32 matches the Python port used by the reference", () => {
  // first draws from bgpsim.Mulberry32(1) and Mulberry32(2**32 - 1)
  const a = new m.Sim(m.GAO, "gr", 0, 1).rng;
  assert.deepEqual([a(), a(), a()], [0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
  const b = new m.Sim(m.GAO, "gr", 0, 4294967295).rng;
  assert.deepEqual([b(), b()], [0.8964226141106337, 0.189478256739676]);
});

test("fixtures cover both presets, both events and both MRAI values", () => {
  assert.ok(fixtures.cases.length >= 60);
  for (const p of ["clique", "gao"]) {
    for (const ev of ["withdraw", "announce"]) {
      for (const mrai of [0, 30]) assert.ok(fixtures.cases.some((c) => c.preset === p && c.event === ev && c.mrai === mrai));
    }
  }
});

test("every event matches the Python reference", () => {
  for (const [i, c] of fixtures.cases.entries()) {
    const topo = { nodes: c.topo.nodes, edges: c.topo.edges, origin: c.topo.origin };
    const run = m.simulate(topo, c.policy, c.event, c.mrai, c.seed);
    const idx = (n) => topo.nodes.indexOf(n);
    assert.deepEqual(run.steps[1].snap.best, c.start, `case ${i}: state after the origin's change`);
    const ev = run.steps.slice(2);
    assert.equal(ev.length, c.steps.length, `case ${i}: number of events`);
    c.steps.forEach(([kind, t, from, to, route, best, sent], k) => {
      const s = ev[k];
      assert.equal(s.kind, kind === "m" ? "msg" : "timer", `case ${i} event ${k} kind`);
      assert.ok(close(s.snap.t, t), `case ${i} event ${k} time ${s.snap.t} vs ${t}`);
      assert.equal(s.from, from, `case ${i} event ${k} from`);
      assert.equal(s.to, to, `case ${i} event ${k} to`);
      assert.deepEqual(s.route, route, `case ${i} event ${k} route`);
      if (kind === "m") assert.deepEqual(s.snap.best[idx(to)], best, `case ${i} event ${k} best`);
      assert.equal(s.snap.sent, sent, `case ${i} event ${k} sent`);
    });
    assert.deepEqual(run.steps.at(-1).snap.best, c.final, `case ${i}: final state`);
    assert.equal(run.sent, c.sent);
    assert.equal(run.withdrawals, c.withdrawals);
    assert.ok(close(run.settle, c.settle));
  }
});

function rel(topo) {
  const t = new Map(topo.nodes.map((n) => [n, new Map()]));
  for (const [a, b, k] of topo.edges) {
    if (k === "peer") {
      t.get(a).set(b, "peer");
      t.get(b).set(a, "peer");
    } else {
      t.get(a).set(b, "customer");
      t.get(b).set(a, "provider");
    }
  }
  return t;
}

/** Valley-free: zero or more customer-to-provider hops, at most one peer hop, then provider-to-customer hops. */
function valleyFree(R, me, path) {
  const hops = [me, ...path];
  let phase = 0; // 0 climbing, 1 after the peer hop or going down
  for (let i = 0; i + 1 < hops.length; i++) {
    // traffic direction me -> origin; the route was learned in the reverse direction
    const r = R.get(hops[i]).get(hops[i + 1]);
    if (r === "provider") {
      if (phase !== 0) return false;
    } else if (r === "peer") {
      if (phase !== 0) return false;
      phase = 1;
    } else phase = 1;
  }
  return true;
}

/** The Gao-Rexford stable state's route class and length for each AS, without simulating. */
function stableClasses(topo) {
  const R = rel(topo);
  const INF = Infinity;
  const cust = new Map(topo.nodes.map((n) => [n, INF]));
  cust.set(topo.origin, 0);
  // customer routes: shortest chain of provider -> customer links down to the origin
  for (let changed = true; changed; ) {
    changed = false;
    for (const n of topo.nodes) {
      for (const [k, r] of R.get(n)) {
        if (r === "customer" && cust.get(k) + 1 < cust.get(n)) {
          cust.set(n, cust.get(k) + 1);
          changed = true;
        }
      }
    }
  }
  const out = new Map();
  for (const n of topo.nodes) {
    if (cust.get(n) < INF) out.set(n, ["customer", cust.get(n)]);
  }
  for (const n of topo.nodes) {
    if (out.has(n)) continue;
    let best = INF;
    for (const [k, r] of R.get(n)) if (r === "peer" && cust.get(k) < INF) best = Math.min(best, cust.get(k) + 1);
    if (best < INF) out.set(n, ["peer", best]);
  }
  // provider routes: a provider exports whatever it selected
  for (let changed = true; changed; ) {
    changed = false;
    for (const n of topo.nodes) {
      const cur = out.get(n);
      if (cur && cur[0] !== "provider") continue;
      let best = INF;
      for (const [k, r] of R.get(n)) if (r === "provider" && out.has(k)) best = Math.min(best, out.get(k)[1] + 1);
      if (best < INF && (!cur || best < cur[1])) {
        out.set(n, ["provider", best]);
        changed = true;
      }
    }
  }
  return out;
}

function checkFinal(topo, policy, best) {
  const R = rel(topo);
  topo.nodes.forEach((n, i) => {
    const p = best[i];
    if (n === topo.origin) return assert.deepEqual(p, []);
    assert.ok(p !== null, `AS ${n} has a route`);
    assert.equal(p.at(-1), topo.origin);
    assert.ok(!p.includes(n) && new Set(p).size === p.length, "loop-free");
    [n, ...p].forEach((a, j, h) => j + 1 < h.length && assert.ok(R.get(a).has(h[j + 1]), "adjacent"));
    if (policy === "gr") assert.ok(valleyFree(R, n, p), `valley-free ${n}: ${p}`);
  });
  if (policy === "gr") {
    const cls = stableClasses(topo);
    topo.nodes.forEach((n, i) => {
      if (n === topo.origin) return;
      const [c, len] = cls.get(n);
      const p = best[i];
      assert.equal(R.get(n).get(p[0]), c, `AS ${n} route class`);
      assert.equal(p.length, len, `AS ${n} path length`);
    });
  }
}

test("converged states are loop-free, valley-free and match the static Gao-Rexford solution", () => {
  for (const c of fixtures.cases) {
    const topo = c.topo;
    const run = m.simulate(topo, c.policy, c.event, c.mrai, c.seed);
    const last = run.steps.at(-1).snap;
    if (c.event === "withdraw") assert.ok(last.best.every((p) => p === null));
    else checkFinal(topo, c.policy, last.best);
    assert.equal(last.inFlight.length, 0);
    assert.equal(last.held.length, 0);
  }
  for (const p of m.PRESETS) {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const mrai of [0, 30]) checkFinal(p.topo, p.policy, m.simulate(p.topo, p.policy, "announce", mrai, seed).steps.at(-1).snap.best);
    }
  }
});

test("the decision table names the selected route and why each other loses", () => {
  const p = m.preset("gao");
  const run = m.simulate(p.topo, p.policy, "announce", 0, 1);
  const snap = run.steps.at(-1).snap;
  for (const n of p.topo.nodes) {
    const rows = m.decision(p.topo, p.policy, snap, n);
    const best = rows.filter((x) => x.verdict === "best");
    if (n === p.topo.origin) assert.equal(best.length, 0);
    else assert.equal(best.length, 1, `AS ${n}`);
  }
});

test("MRAI holds updates: with 30 s the withdrawal takes at least one interval in the clique", () => {
  const p = m.preset("clique");
  const fast = m.simulate(p.topo, p.policy, "withdraw", 0, 1);
  const slow = m.simulate(p.topo, p.policy, "withdraw", 30, 1);
  assert.ok(fast.settle < 1);
  assert.ok(slow.settle >= 30);
  assert.ok(slow.sent <= fast.sent);
});

test("render works for both presets and every control state", () => {
  for (const id of ["clique", "gao"]) {
    const html = r.render({ preset: id });
    assert.match(html, /<figure class="bgpx"/);
    assert.ok(!html.includes("undefined") && !html.includes("NaN"));
    const st = r.initialState({ preset: id });
    for (const ev of ["withdraw", "announce"]) {
      for (const mrai of [0, 30]) {
        r.configure(st, ev, mrai);
        for (st.step = 0; st.step < st.run.steps.length; st.step++) {
          const parts = [r.chart(st), r.narration(st), r.tally(st), r.table(st)].join("");
          assert.ok(!parts.includes("undefined") && !parts.includes("NaN"), `${id} ${ev} ${mrai} step ${st.step}`);
        }
      }
    }
  }
});

test("switching topology keeps the event and MRAI and resets the step and table", () => {
  const st = r.initialState({ preset: "clique", event: "withdraw", mrai: 30 });
  st.step = 5;
  r.choosePreset(st, "gao");
  assert.equal(st.preset.id, "gao");
  assert.equal(st.event, "withdraw");
  assert.equal(st.mrai, 30);
  assert.equal(st.step, 0);
  assert.equal(st.focus, 2);
  assert.equal((r.focusOptions(st).match(/<option/g) || []).length, 8);
  // both topologies draw at the same size and pad the table to the same rows
  const g = r.initialState({ preset: "gao" });
  const c = r.initialState({ preset: "clique" });
  assert.equal(g.preset.height, c.preset.height);
  const rows = (s) => (r.table(s).match(/<tr/g) || []).length;
  assert.equal(rows(g), rows(c));
  const html = r.render({ preset: "clique" });
  assert.match(html, /name="pre-gao"/);
});

test("every edge is visible: no line passes under a node other than its two ends", () => {
  // Pixel geometry as render.ts draws it: width 600, padding 50 / 42 / 44, node ring radius 23.
  for (const p of m.PRESETS) {
    const pt = (n) => [50 + p.xy[n][0] * 500, 42 + p.xy[n][1] * (p.height - 86)];
    for (const [a, b] of p.topo.edges) {
      const [x1, y1] = pt(a);
      const [x2, y2] = pt(b);
      for (const n of p.topo.nodes) {
        if (n === a || n === b) continue;
        const [x, y] = pt(n);
        const t = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)));
        const d = Math.hypot(x - (x1 + t * (x2 - x1)), y - (y1 + t * (y2 - y1)));
        assert.ok(d > 23 + 8, `${p.id}: edge ${a}-${b} passes ${d.toFixed(1)} px from AS ${n}`);
      }
    }
  }
});

test("labels: the origin reads 'not announced' before an announcement; the tally names UPDATEs", () => {
  const st = r.initialState({ preset: "gao", event: "announce" });
  assert.match(r.chart(st), />not announced</);
  assert.doesNotMatch(r.chart(st), />withdrawn</);
  const w = r.initialState({ preset: "gao", event: "withdraw" });
  w.step = w.run.steps.length - 1;
  assert.match(r.chart(w), />withdrawn</);
  assert.match(r.tally(w), /after \d+ UPDATEs</);
});

// Checks the switched-LAN figure three ways:
//  1. every port state change matches a separate Python model of Linux's
//     802.1D state machine (switching-experiments/stp_ref.py, whose runs are
//     stored in figure_fixtures.json), on the note's LAN and 90 random LANs;
//  2. the simulated LAN reproduces what real Linux bridges did in the
//     experiment (switching-experiments/summary.json): the same tree, the same
//     port state changes after each failure within the timing jitter of the
//     kernel's timers, and the same outage lengths;
//  3. properties any correct run must have, on random LANs: one root (the
//     lowest bridge ID), every switch at its shortest path cost to it, the
//     forwarding links forming a spanning tree of each connected part, and
//     frames on that tree delivered exactly once.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/switched-lan/model.ts");
const r = await load("components/switched-lan/render.ts");
const dir = new URL("../../../../content/systems/networks/2-direct-links/switching-experiments/", import.meta.url);
const fixtures = JSON.parse(readFileSync(new URL("figure_fixtures.json", dir), "utf8"));
const kernel = JSON.parse(readFileSync(new URL("summary.json", dir), "utf8"));

const topoOf = (c) => ({
  switches: c.switches.map(([name, id]) => ({ name, id })),
  links: c.links.map(([a, b, cost]) => ({ a, b, cost })),
  hosts: c.hosts.map(([name, sw]) => ({ name, sw })),
});

const portLog = (run) =>
  run.changes
    .filter((c) => c.kind === "port")
    .map((c) => `${c.t}/${run.net.ports[c.at].sw}/${run.net.ports[c.at].no}/${c.to[0]}`)
    .join(" ");

test("every port state change matches the Python reference", () => {
  assert.ok(fixtures.cases.length >= 90);
  assert.ok(fixtures.cases.filter((c) => c.fail >= 0).length >= 60);
  for (const c of fixtures.cases) {
    const run = m.runStp(topoOf(c), c.fail, c.fail_at);
    assert.equal(portLog(run), c.log, c.name);
    const last = run.steps[run.steps.length - 1];
    c.final.forEach(([name, root, cost, rootNo], sw) => {
      assert.equal(last.root[sw], root, `${c.name} ${name} root`);
      assert.equal(last.cost[sw], cost, `${c.name} ${name} cost`);
      assert.equal(last.rootPort[sw] < 0 ? 0 : run.net.ports[last.rootPort[sw]].no, rootNo, `${c.name} ${name} root port`);
    });
  }
});

test("the comparison would notice a wrong model", () => {
  const c = fixtures.cases.find((x) => x.name === "lan-fail-0");
  const run = m.runStp(topoOf(c), c.fail, c.fail_at + 1000);
  assert.notEqual(portLog(run), c.log);
});

// Names the experiment gives a bridge port: "s3s2" is S3's port to S2.
const kname = (net, p) => {
  const port = net.ports[p];
  const me = net.topo.switches[port.sw].name;
  const other = port.host >= 0 ? `h${net.topo.hosts[port.host].name}` : net.topo.switches[net.ports[port.peer].sw].name;
  return `${me}${other}`.toLowerCase();
};
const linkIndex = (name) => m.LAN.links.findIndex((l) => `${l.a}-${l.b}` === name);

test("Linux bridges formed the same tree at the same times", () => {
  const net = m.build(m.LAN);
  const run = m.runStp(m.LAN, -1, 0, 40000);
  const first = new Map();
  for (const c of run.changes) {
    if (c.kind !== "port" || c.t === 0) continue;
    const key = `${kname(net, c.at)}:${c.to}`;
    if (!first.has(key)) first.set(key, c.t / 1000);
  }
  let checked = 0;
  for (const runs of Object.values(kernel.stp)) {
    for (const k of runs) {
      for (const [t, port, st] of k.initial) {
        if (st === "listening" && t < 0.5) continue; // power-on, both start there
        const sim = first.get(`${port}:${st}`);
        assert.ok(sim !== undefined, `the kernel moved ${port} to ${st}, the model never did`);
        const tol = st === "blocking" ? 1.6 : 0.6;
        assert.ok(Math.abs(sim - t) <= tol, `${port} ${st}: kernel ${t} s, model ${sim} s`);
        checked++;
      }
      // the kernel delivers the first probe once every port on the path forwards
      assert.ok(Math.abs(k.first_delivery - 30) < 0.6, `first delivery ${k.first_delivery}`);
    }
  }
  assert.ok(checked > 300);
});

test("after each failure Linux bridges made the same port changes, within timer jitter", () => {
  const net = m.build(m.LAN);
  for (const [link, runs] of Object.entries(kernel.stp)) {
    const l = linkIndex(link);
    assert.ok(l >= 0);
    for (const k of runs) {
      const failAt = Math.round(k.t_fail * 1000);
      const run = m.runStp(m.LAN, l, failAt);
      const sim = run.changes
        .filter((c) => c.kind === "port" && c.t >= failAt && net.ports[c.at].host < 0 && c.to !== "disabled")
        .map((c) => [(c.t - failAt) / 1000, kname(net, c.at), c.to]);
      const real = k.after_failure.filter(([, , st]) => st !== "disabled");
      assert.deepEqual(
        sim.map(([, p, s]) => `${p}:${s}`),
        real.map(([, p, s]) => `${p}:${s}`),
        `${link}: sequence of port changes`,
      );
      // Linux rounds its hello timer to whole seconds and holds a BPDU for up to 1 s
      sim.forEach(([t], i) => assert.ok(Math.abs(t - real[i][0]) <= 2.5, `${link} ${real[i][1]} ${real[i][2]}: kernel ${real[i][0]} s, model ${t} s`));
      // final tree: root port numbers and path costs
      const last = run.steps[run.steps.length - 1];
      m.LAN.switches.forEach((s, sw) => {
        const [rootNo, cost] = k.final[s.name];
        assert.equal(last.cost[sw], cost, `${link} ${s.name} cost`);
        assert.equal(last.rootPort[sw] < 0 ? 0 : net.ports[last.rootPort[sw]].no, rootNo, `${link} ${s.name} root port`);
      });
      // the outage ends when the last port on the new path forwards
      const worst = Math.max(...Object.values(k.outage_s));
      const fwd = sim.filter(([, , s]) => s === "forwarding").map(([t]) => t);
      const predicted = fwd.length ? Math.max(...fwd) : 0;
      assert.ok(Math.abs(worst - predicted) <= 2.6, `${link}: outage kernel ${worst} s, model ${predicted} s`);
    }
  }
});

test("frame forwarding matches the kernel learning experiment", () => {
  const topo = { switches: [{ name: "S1", id: 1 }], links: [], hosts: ["A", "B", "C"].map((name) => ({ name, sw: "S1" })) };
  const net = m.build(topo);
  const fdb = m.emptyFdb(net);
  const on = net.ports.map(() => true);
  const cGot = [
    [0, 1],
    [1, 0],
    [0, 1],
  ].map(([s, d]) => m.sendFrame(net, fdb, on, s, d).delivered[2]);
  for (const runs of Object.values(kernel.learning)) for (const steps of runs.steps) assert.deepEqual(steps.slice(0, 3), cGot);
});

// ---------------------------------------------------------------------------
// properties on random LANs

function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomLan(rand) {
  const n = 3 + Math.floor(rand() * 6);
  const ids = new Set();
  while (ids.size < n) ids.add(1 + Math.floor(rand() * 60000));
  const switches = [...ids].map((id, i) => ({ name: `S${i + 1}`, id }));
  const costs = [2, 4, 4, 19, 100];
  const links = [];
  for (let i = 1; i < n; i++) links.push({ a: `S${1 + Math.floor(rand() * i)}`, b: `S${i + 1}`, cost: costs[Math.floor(rand() * 5)] });
  for (let k = 0; k < 1 + Math.floor(rand() * n); k++) {
    const a = Math.floor(rand() * n);
    let b = Math.floor(rand() * (n - 1));
    if (b >= a) b++;
    links.push({ a: `S${a + 1}`, b: `S${b + 1}`, cost: costs[Math.floor(rand() * 5)] });
  }
  const hosts = ["A", "B", "C"].map((name) => ({ name, sw: `S${1 + Math.floor(rand() * n)}` }));
  return { switches, links, hosts };
}

/** Connected parts and shortest path costs to each part's lowest ID, skipping link `cut`. */
function reference(topo, cut) {
  const n = topo.switches.length;
  const ix = new Map(topo.switches.map((s, i) => [s.name, i]));
  const adj = topo.switches.map(() => []);
  topo.links.forEach((l, i) => {
    if (i === cut) return;
    adj[ix.get(l.a)].push([ix.get(l.b), l.cost]);
    adj[ix.get(l.b)].push([ix.get(l.a), l.cost]);
  });
  const part = Array(n).fill(-1);
  for (let s = 0; s < n; s++) {
    if (part[s] >= 0) continue;
    const q = [s];
    part[s] = s;
    for (let i = 0; i < q.length; i++) for (const [v] of adj[q[i]]) if (part[v] < 0) (part[v] = s), q.push(v);
  }
  const rootOf = (p) => topo.switches.map((s, i) => [s.id, i]).filter(([, i]) => part[i] === p).sort((a, b) => a[0] - b[0])[0][1];
  const dist = Array(n).fill(Infinity);
  const roots = new Set(part.map(rootOf));
  for (const r of roots) dist[r] = 0;
  const done = Array(n).fill(false);
  for (let k = 0; k < n; k++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    done[u] = true;
    for (const [v, c] of adj[u]) if (dist[u] + c < dist[v]) dist[v] = dist[u] + c;
  }
  return { part, root: part.map((p) => topo.switches[rootOf(p)].id), dist };
}

function checkTree(topo, net, states, cut, label) {
  const ref = reference(topo, cut);
  const n = topo.switches.length;
  // links whose both ends forward
  const up = net.linkPorts.map(([a, b]) => states[a] === "forwarding" && states[b] === "forwarding");
  const parent = [...Array(n).keys()];
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  let edges = 0;
  net.linkPorts.forEach(([a, b], i) => {
    if (!up[i]) return;
    assert.notEqual(i, cut, `${label}: failed link forwards`);
    const x = find(net.ports[a].sw);
    const y = find(net.ports[b].sw);
    assert.notEqual(x, y, `${label}: forwarding links form a loop`);
    parent[x] = y;
    edges++;
  });
  const parts = new Set(ref.part).size;
  assert.equal(edges, n - parts, `${label}: forwarding links do not span every connected part`);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (ref.part[i] === ref.part[j]) assert.equal(find(i), find(j), label);
  return ref;
}

test("random LANs converge to a shortest-path spanning tree, before and after a failure", () => {
  const rand = mulberry(7);
  for (let k = 0; k < 150; k++) {
    const topo = randomLan(rand);
    const net = m.build(topo);
    const cut = Math.floor(rand() * topo.links.length);
    const run = m.runStp(topo, cut, 41000, 150000);
    const before = run.steps.filter((s) => s.t < 41000).at(-1);
    const after = run.steps.at(-1);
    for (const [snap, c, label] of [
      [before, -1, `lan ${k} before`],
      [after, cut, `lan ${k} after cutting ${cut}`],
    ]) {
      const ref = checkTree(topo, net, snap.state, c, label);
      topo.switches.forEach((_, sw) => {
        assert.equal(snap.root[sw], ref.root[sw], `${label}: root of S${sw + 1}`);
        assert.equal(snap.cost[sw], ref.dist[sw], `${label}: cost of S${sw + 1}`);
      });
    }
  }
});

test("on the tree every frame arrives exactly once; without it a broadcast never dies out", () => {
  const rand = mulberry(11);
  for (let k = 0; k < 100; k++) {
    const topo = randomLan(rand);
    const net = m.build(topo);
    const act = m.convergedActive(topo);
    const ref = reference(topo, -1);
    const hostSw = topo.hosts.map((h) => topo.switches.findIndex((s) => s.name === h.sw));
    const fdb = m.emptyFdb(net);
    for (let s = 0; s < 3; s++) {
      const b = m.sendFrame(net, fdb, act, s, -1);
      assert.equal(b.unbounded, false);
      b.delivered.forEach((got, h) => assert.equal(got, h === s ? 0 : ref.part[hostSw[h]] === ref.part[hostSw[s]] ? 1 : 0, `lan ${k} broadcast from ${s} to ${h}`));
    }
    // every host has now been learned everywhere: unicast goes to its destination only
    for (let s = 0; s < 3; s++) {
      for (let d = 0; d < 3; d++) {
        if (s === d) continue;
        const u = m.sendFrame(net, fdb, act, s, d);
        assert.equal(u.flooded.length, 0, `lan ${k} ${s}->${d} flooded after learning`);
        u.delivered.forEach((got, h) => assert.equal(got, h === d && ref.part[hostSw[h]] === ref.part[hostSw[s]] ? 1 : 0));
      }
    }
  }
  const net = m.build(m.LAN);
  const storm = m.sendFrame(net, m.emptyFdb(net), net.ports.map(() => true), 0, -1);
  assert.equal(storm.unbounded, true);
  for (let i = 1; i < storm.inFlight.length; i++) assert.ok(storm.inFlight[i] >= storm.inFlight[i - 1]);
});

test("the build-time figure renders every preset, and its labels fit at phone sizes", () => {
  for (const props of [{}, { preset: "storm" }, { preset: "stp" }, { preset: "stp", fail: "S1-S3" }, { preset: "stp", fail: "S3-S4" }]) {
    const html = r.render(props);
    assert.match(html, /<figure class="sl"/);
    assert.doesNotMatch(html, /undefined|NaN/);
    assert.doesNotMatch(html, /\bid="/, "no page-global ids");
    for (const svg of html.match(/<svg[\s\S]*?<\/svg>/g)) {
      const vb = viewBox(svg);
      for (const sizes of [
        { "sl-name": 15, "sl-sub": 11.5, "sl-cost": 12, "sl-row": 12, "sl-tick": 11 },
        { "sl-name": 18, "sl-sub": 14, "sl-cost": 15, "sl-row": 19, "sl-tick": 18 },
      ]) {
        assert.deepEqual(overflow(texts(svg, sizes), vb), [], JSON.stringify(props));
      }
    }
  }
  // every step of every failure renders
  for (const fail of r.FAILS) {
    const s = r.initialState({ preset: "stp" });
    r.setFail(s, fail);
    for (s.step = 0; s.step < s.run.steps.length; s.step++) {
      assert.ok(r.stpNarration(s).length > 20);
      assert.doesNotMatch(r.diagram(s) + r.timeline(s), /undefined|NaN/);
    }
  }
});

// Checks the topological-order figure against independent references: the
// Python harness of the DAG note (content/algorithms/graphs/DAGs-experiments/
// figure_reference.py, which writes figure_fixtures.json with its own Kahn's
// algorithm and the list-schedule simulator used for the measurements), and
// properties of random DAGs: every Kahn output is a topological order, a
// cycle leaves vertices unordered, and every list schedule respects the
// dependencies, uses at most p workers at once, and lies between max(W/p, L)
// and Graham's bound W/p + (1 - 1/p)L, reaching L with p >= n.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/topo-order/model.ts");
const r = await load("components/topo-order/render.ts");
const d = await load("components/topo-order/data.ts");
const fx = JSON.parse(readFileSync(new URL("../../../../content/algorithms/graphs/DAGs-experiments/figure_fixtures.json", import.meta.url), "utf8"));

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random DAG: edges only from lower to higher index under a random relabelling. */
function randomDag(seed) {
  const rand = rng(seed);
  const n = 1 + Math.floor(rand() * 14);
  const perm = Array.from({ length: n }, (_, i) => i).sort(() => rand() - 0.5);
  const p = [0.1, 0.25, 0.5][Math.floor(rand() * 3)];
  const edges = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (rand() < p) edges.push([perm[i], perm[j]]);
  return { names: Array.from({ length: n }, (_, i) => `v${String.fromCharCode(97 + ((i * 7) % 26))}${i}`), edges };
}

function randomJobs(seed) {
  const rand = rng(seed + 1000);
  const g = randomDag(seed);
  const jobs = g.names.map((name) => ({ name, kind: rand() < 0.15 ? "phony" : "compile", ms: 0, deps: [] }));
  for (const j of jobs) j.ms = j.kind === "phony" ? 0 : 1 + Math.floor(rand() * 50);
  for (const [a, b] of g.edges) jobs[b].deps.push(a);
  return jobs;
}

const isTopo = (dag, order) => {
  const pos = new Map(order.map((v, i) => [v, i]));
  return order.length === dag.names.length && dag.edges.every(([a, b]) => pos.get(a) < pos.get(b));
};

test("Kahn's algorithm on the httpx graph matches the Python reference for each ready-set structure", () => {
  for (const disc of ["fifo", "lifo", "name"]) {
    const run = m.kahn(d.PACKAGES, disc);
    assert.deepEqual(run.states.at(-1).order, fx.kahn[disc], disc);
    assert.equal(run.stuck.length, 0);
    assert.ok(isTopo(d.PACKAGES, run.states.at(-1).order));
  }
  // the three structures give three different orders
  assert.equal(new Set(Object.values(fx.kahn).map((o) => o.join())).size, 3);
});

test("Kahn's states: counts equal unprocessed predecessors, and the ready set is exactly the count-0 vertices not yet output", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const g = randomDag(seed);
    for (const disc of ["fifo", "lifo", "name"]) {
      const run = m.kahn(g, disc);
      assert.ok(isTopo(g, run.states.at(-1).order), `seed ${seed} ${disc}`);
      for (const s of run.states) {
        const out = new Set(s.order);
        g.names.forEach((_, v) => {
          const c = g.edges.filter(([a, b]) => b === v && !out.has(a)).length;
          assert.equal(s.indeg[v], c);
        });
        const want = g.names.map((_, v) => v).filter((v) => !out.has(v) && s.indeg[v] === 0);
        assert.deepEqual([...s.ready].sort((a, b) => a - b), want);
      }
    }
  }
});

test("a cycle leaves exactly the vertices on or after it unordered", () => {
  const g = { names: ["a", "b", "c", "d"], edges: [[0, 1], [1, 2], [2, 1], [2, 3]] };
  const run = m.kahn(g);
  assert.deepEqual(run.states.at(-1).order, [0]);
  assert.deepEqual(run.stuck, [1, 2, 3]);
});

test("the zstd schedules match the Python simulator for every rule and p = 1..8", () => {
  const st = m.stats(d.BUILD);
  assert.equal(st.W, fx.W);
  assert.equal(st.L, fx.L);
  for (const prio of ["manifest", "chain", "critical"]) {
    const got = [1, 2, 3, 4, 5, 6, 7, 8].map((p) => m.schedule(d.BUILD, p, prio).makespan);
    assert.deepEqual(got, fx.makespan[prio], prio);
  }
  // the critical path's durations sum to L and it is a chain
  const path = st.path;
  assert.equal(path.reduce((s, v) => s + d.BUILD[v].ms, 0), st.L);
});

test("list schedules are feasible and lie between max(W/p, L) and Graham's bound", () => {
  for (let seed = 1; seed <= 400; seed++) {
    const jobs = randomJobs(seed);
    const st = m.stats(jobs);
    for (const prio of ["manifest", "chain", "critical"]) {
      for (const p of [1, 2, 3, 5, 8, 64]) {
        const s = m.schedule(jobs, p, prio);
        const fin = jobs.map((j, v) => s.start[v] + j.ms);
        jobs.forEach((j, v) => j.deps.forEach((u) => assert.ok(fin[u] <= s.start[v], `seed ${seed}: ${u} before ${v}`)));
        // at most p commands at once, and never two on one worker
        const real = jobs.map((_, v) => v).filter((v) => jobs[v].ms > 0);
        for (const v of real) {
          const at = real.filter((u) => s.start[u] <= s.start[v] && s.start[v] < fin[u]);
          assert.ok(at.length <= p);
          assert.equal(new Set(at.map((u) => s.lane[u])).size, at.length);
        }
        const b = m.bounds(st, p);
        assert.ok(s.makespan >= b.lower - 1e-9, `seed ${seed} p ${p} ${prio}`);
        assert.ok(s.makespan <= b.graham + 1e-9, `seed ${seed} p ${p} ${prio}`);
        if (p === 1) assert.equal(s.makespan, st.W);
        if (p >= jobs.length) assert.equal(s.makespan, st.L);
      }
    }
  }
});

test("the httpx drawing: edges clear every pill other than their ends, pills do not overlap", () => {
  const xy = r.layout(d.PACKAGES);
  const W = r.PILL_W / 2 + 6;
  const H = r.PILL_H / 2 + 6;
  for (const [a, b] of d.PACKAGES.edges) {
    const e = r.edgeEnds(xy[a], xy[b]);
    for (let t = 0; t <= 1; t += 0.02) {
      const x = e.x1 + t * (e.x2 - e.x1);
      const y = e.y1 + t * (e.y2 - e.y1);
      xy.forEach(([cx, cy], v) => {
        if (v === a || v === b) return;
        assert.ok(Math.abs(x - cx) > W || Math.abs(y - cy) > H, `${d.PACKAGES.names[a]} -> ${d.PACKAGES.names[b]} crosses ${d.PACKAGES.names[v]}`);
      });
    }
  }
  xy.forEach(([x, y], v) => {
    assert.ok(x - r.PILL_W / 2 >= 0 && x + r.PILL_W / 2 <= r.G_W && y - r.PILL_H / 2 + 4 - 12 >= 0 && y + r.PILL_H / 2 <= r.G_H, d.PACKAGES.names[v]);
    xy.forEach(([x2, y2], u) => {
      if (u > v) assert.ok(Math.abs(x - x2) >= r.PILL_W + 10 || Math.abs(y - y2) >= r.PILL_H + 10);
    });
  });
});

test("names fit their pills and labels stay inside the SVG at desktop and phone sizes", () => {
  for (const disc of ["fifo", "lifo", "name"]) {
    for (let step = 0; step <= 7; step++) {
      const svg = r.graphSvg(r.RULE_ORDERS[disc].slice(0, step));
      for (const size of ["desktop", "phone"]) {
        const boxes = texts(svg, { "topo-name": r.NAME_SIZE[size], "topo-count": r.BADGE_SIZE[size] });
        assert.deepEqual(overflow(boxes, viewBox(svg)), []);
        assert.deepEqual(overlaps(boxes.filter((b) => b.label.length > 2)), [], size);
        for (const bx of boxes.filter((b) => b.size === r.NAME_SIZE[size])) assert.ok(bx.x2 - bx.x1 <= r.PILL_W - 8, `${bx.label} at ${size}`);
      }
    }
  }
});

test("Gantt ticks and lane numbers stay inside the SVG and apart at every p", () => {
  for (let p = 1; p <= 8; p++) {
    for (const prio of ["manifest", "chain", "critical"]) {
      const svg = r.ganttSvg({ p, priority: prio });
      const [w, h] = viewBox(svg);
      for (const size of ["desktop", "phone"]) {
        const boxes = texts(svg, { "topo-tick": r.TICK_SIZE[size], "topo-lane-name": r.TICK_SIZE[size] });
        // the viewBox starts at y = -6
        const shifted = boxes.map((b) => ({ ...b, y1: b.y1 + 6, y2: b.y2 + 6 }));
        assert.deepEqual(overflow(shifted, [w, h]), []);
        assert.deepEqual(overlaps(boxes, 2), [], `p ${p} ${size}`);
      }
    }
  }
});

function permutations(n) {
  if (n === 0) return [[]];
  const out = [];
  for (const p of permutations(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}

test("the httpx graph has 80 topological orders, by brute force over all 5,040 permutations", () => {
  const all = permutations(d.PACKAGES.names.length).filter((o) => isTopo(d.PACKAGES, o));
  assert.equal(all.length, 80);
  assert.equal(m.countOrders(d.PACKAGES), 80);
  assert.equal(r.TOTAL_ORDERS, 80);
  // the count after any valid prefix equals the brute-force count of orders with that prefix
  for (const o of all.slice(0, 20)) {
    for (let k = 0; k <= o.length; k++) {
      const pre = o.slice(0, k);
      const want = all.filter((x) => pre.every((v, i) => x[i] === v)).length;
      assert.equal(m.countOrders(d.PACKAGES, pre), want, pre.join());
    }
  }
});

test("countOrders matches brute force on random DAGs of up to 8 vertices", () => {
  for (let seed = 1; seed <= 120; seed++) {
    const g = randomDag(seed);
    if (g.names.length > 8) continue;
    const want = permutations(g.names.length).filter((o) => isTopo(g, o)).length;
    assert.equal(m.countOrders(g), want, `seed ${seed}`);
  }
});

test("replay of a structure's own choices reproduces Kahn's states, and rejects a package that is not ready", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const g = randomDag(seed);
    for (const disc of ["fifo", "lifo", "name"]) {
      const run = m.kahn(g, disc);
      run.states.forEach((st, i) => {
        const got = m.replay(g, st.order);
        assert.deepEqual(got.indeg, st.indeg);
        assert.deepEqual([...got.ready].sort((a, b) => a - b), [...st.ready].sort((a, b) => a - b));
        assert.deepEqual([...got.released].sort(), [...st.released].sort(), `seed ${seed} ${disc} step ${i}`);
      });
    }
  }
  const httpx = d.PACKAGES.names.indexOf("httpx");
  assert.throws(() => m.replay(d.PACKAGES, [httpx]), /not ready/);
});

test("the reader's picks: every random sequence of ready choices ends in a topological order", () => {
  const rand = rng(99);
  for (let trial = 0; trial < 300; trial++) {
    const order = [];
    for (;;) {
      const st = m.replay(d.PACKAGES, order);
      if (!st.ready.length) break;
      order.push(st.ready[Math.floor(rand() * st.ready.length)]);
    }
    assert.ok(isTopo(d.PACKAGES, order));
    assert.match(r.countText(order), /This is 1 of the 80/);
  }
});

test("the rule rows mark agreement with the reader's choices", () => {
  const fifo = r.RULE_ORDERS.fifo;
  const html = r.rulesHtml(fifo.slice(0, 3));
  assert.equal((html.match(/agrees so far/g) || []).length >= 1, true);
  const full = r.rulesHtml(fifo);
  assert.match(full, /same order/);
  assert.equal((r.rulesHtml(fifo).match(/topo-same/g) || []).length >= fifo.length, true);
  const ends = r.kahnNarration(fifo);
  assert.match(ends, /a queue produces/);
  const httpx = d.PACKAGES.names.indexOf("httpx");
  assert.match(r.waitText([], httpx), /httpx is not ready: it still depends on/);
});

test("render: both presets, controls disabled, readout numbers match the model", () => {
  const k = r.render({ preset: "kahn" });
  assert.match(k, /data-preset="kahn"/);
  assert.equal((k.match(/name="pick"/g) || []).length, m.replay(d.PACKAGES, []).ready.length);
  assert.match(k, /80 topological orders exist/);
  assert.ok(!/<button(?![^>]*disabled)/.test(k));
  const s = r.render({ preset: "schedule" });
  assert.match(s, /data-preset="schedule"/);
  assert.ok(!/<button(?![^>]*disabled)/.test(s));
  const mk = m.schedule(d.BUILD, r.SCHED_DEFAULT.p, r.SCHED_DEFAULT.priority).makespan;
  assert.ok(s.includes(`${(mk / 1000).toFixed(1)} s`));
  assert.equal(r.render({}).includes('data-preset="kahn"'), true);
});

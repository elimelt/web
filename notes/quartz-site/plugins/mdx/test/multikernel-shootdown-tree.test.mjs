// The multikernel shootdown tree against independent references: the closed
// form for flat unicast, brute force over every ordering of a node's sends,
// and brute force over every rooted tree on small topologies, which the
// dynamic program's optimum must match.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/multikernel-shootdown-tree/model.ts");
const r = await load("components/multikernel-shootdown-tree/render.ts");

// A plain re-implementation of the timing rule: a node's k-th send arrives
// k*o + latency after the node has the message.
function bruteTime(topo, c, parent, orderOf) {
  const n = parent.length;
  const kids = Array.from({ length: n }, () => []);
  for (let v = 1; v < n; v++) kids[parent[v]].push(v);
  const t = new Array(n).fill(null);
  t[0] = 0;
  const visit = (v) => {
    const order = orderOf ? orderOf(v, kids[v]) : kids[v];
    order.forEach((k, i) => {
      t[k] = t[v] + i * c.occupancy + (Math.floor(v / topo.per) === Math.floor(k / topo.per) ? c.local : c.remote);
      visit(k);
    });
  };
  visit(0);
  return Math.max(...t);
}

function* permutations(a) {
  if (a.length <= 1) return yield [...a];
  for (let i = 0; i < a.length; i++) for (const p of permutations([...a.slice(0, i), ...a.slice(i + 1)])) yield [a[i], ...p];
}

// Every parent array on n nodes rooted at 0 that is a tree.
function* allTrees(n) {
  const parent = new Array(n).fill(0);
  parent[0] = -1;
  const rec = function* (v) {
    if (v === n) {
      for (let u = 1; u < n; u++) {
        let x = u;
        for (let steps = 0; x !== 0; steps++) {
          if (steps > n) return;
          x = parent[x];
        }
      }
      yield [...parent];
      return;
    }
    for (let p = 0; p < n; p++) if (p !== v) {
      parent[v] = p;
      yield* rec(v + 1);
    }
  };
  yield* rec(1);
}

const toTree = (parent) => {
  const tree = parent.map(() => []);
  parent.forEach((p, v) => v && tree[p].push(v));
  return tree;
};

// Best time for a fixed tree, trying every order of every node's sends.
function bestOrdering(topo, c, parent) {
  const n = parent.length;
  const kids = Array.from({ length: n }, () => []);
  for (let v = 1; v < n; v++) kids[parent[v]].push(v);
  const span = (v) => {
    let best = Infinity;
    for (const order of permutations(kids[v])) {
      let worst = 0;
      order.forEach((k, i) => {
        worst = Math.max(worst, i * c.occupancy + (Math.floor(v / topo.per) === Math.floor(k / topo.per) ? c.local : c.remote) + span(k));
      });
      best = Math.min(best, worst);
    }
    return best === Infinity ? 0 : best;
  };
  return span(0);
}

test("flat unicast matches its closed form", () => {
  for (const occupancy of [0, 25, 100, 150, 300, 450]) {
    const c = { ...m.COSTS, occupancy };
    const remote = 12;
    const n = 16;
    // other sockets first (k = 0..11), then the 3 local cores (k = 12..14)
    const closed = Math.max((remote - 1) * occupancy + c.remote, (n - 2) * occupancy + c.local);
    assert.equal(m.schedule(m.TOPO, c, m.unicast(m.TOPO), "attached").completion, closed);
    assert.equal(m.schedule(m.TOPO, c, m.unicast(m.TOPO), "slowest").completion, closed);
  }
});

test("the schedule agrees with a plain re-implementation on the reference trees", () => {
  for (const occupancy of [0, 75, 150, 450]) {
    const c = { ...m.COSTS, occupancy };
    for (const tree of [m.unicast(m.TOPO), m.twoLevel(m.TOPO), m.optimal(m.TOPO, c).tree]) {
      const parent = m.parents(tree);
      parent[0] = -1;
      assert.equal(m.schedule(m.TOPO, c, tree, "attached").completion, bruteTime(m.TOPO, c, parent, (v) => tree[v]));
    }
  }
});

for (const topo of [
  { sockets: 2, per: 3 },
  { sockets: 3, per: 2 },
  { sockets: 2, per: 4 },
]) {
  test(`brute force over every tree on ${topo.sockets} sockets of ${topo.per} cores confirms the optimum`, () => {
    const n = topo.sockets * topo.per;
    for (const occupancy of [0, 50, 150, 300, 450]) {
      const c = { local: 450, remote: 550, occupancy };
      let best = Infinity;
      let trees = 0;
      for (const parent of allTrees(n)) {
        trees++;
        const sorted = m.schedule(topo, c, toTree(parent), "slowest").completion;
        if (n <= 6) assert.equal(sorted, bestOrdering(topo, c, parent), "slowest-first is the best order");
        best = Math.min(best, sorted);
      }
      assert.equal(trees, n ** (n - 2) * 1, "Cayley: n^(n-2) labelled trees");
      const opt = m.optimal(topo, c);
      assert.equal(opt.time, best);
      assert.ok(m.isTree(opt.tree));
      assert.equal(m.schedule(topo, c, opt.tree, "attached").completion, best, "the rebuilt tree achieves the optimum");
    }
  });
}

test("one forwarder per socket outperforms unicast once sends occupy the sender, and the optimum is never worse", () => {
  for (const occupancy of [100, 150, 300, 450]) {
    const c = { ...m.COSTS, occupancy };
    const two = m.schedule(m.TOPO, c, m.twoLevel(m.TOPO), "attached").completion;
    const uni = m.schedule(m.TOPO, c, m.unicast(m.TOPO), "attached").completion;
    assert.ok(two < uni);
    assert.ok(m.optimal(m.TOPO, c).time <= two);
  }
  // with free sends, unicast is already optimal
  const free = { ...m.COSTS, occupancy: 0 };
  assert.equal(m.optimal(m.TOPO, free).time, m.COSTS.remote);
});

test("two-level: messaging the remote forwarders first is faster than messaging them last", () => {
  const c = { ...m.COSTS, occupancy: 150 };
  const tree = m.twoLevel(m.TOPO);
  const reversed = tree.map((k, v) => (v === 0 ? [...k].reverse() : k));
  assert.ok(m.schedule(m.TOPO, c, tree, "attached").completion < m.schedule(m.TOPO, c, reversed, "attached").completion);
});

test("reparent refuses cycles and the root, and keeps a tree", () => {
  const t = m.twoLevel(m.TOPO);
  assert.equal(m.reparent(t, 0, 4).ok, false);
  assert.equal(m.reparent(t, 4, 5).ok, false, "5 is below 4");
  assert.equal(m.reparent(t, 4, 4).ok, false);
  const e = m.reparent(t, 5, 9);
  assert.ok(e.ok && m.isTree(e.tree));
  assert.deepEqual(e.tree[9], [5]);
});

test("render returns the finished figure with every control disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="msk" data-start="unicast">/);
  assert.equal((html.match(/class="msk-core/g) || []).length, 32, "16 cores in each layout");
  assert.match(html, /2,550/);
  assert.match(html, /1,450/);
  assert.ok(!/<(input|button|select)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(r.render({ start: "two-level" }), /data-start="two-level"/);
  assert.match(r.render({ start: "nonsense" }), /data-start="unicast"/);
});

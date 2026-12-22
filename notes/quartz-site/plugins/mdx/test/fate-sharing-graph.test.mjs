// Checks the fate-sharing graph against brute force: over every subset of
// failed nodes (gateways and hosts), the datagram connection is alive exactly
// when union-find connects A and B through live nodes, and the circuit is
// alive exactly when no node on its path failed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/fate-sharing-graph/model.ts");
const r = await load("components/fate-sharing-graph/render.ts");

const ids = m.NODES.map((n) => n.id);

function connected(failed) {
  if (failed.has("A") || failed.has("B")) return false;
  const parent = new Map(ids.map((id) => [id, id]));
  const find = (x) => (parent.get(x) === x ? x : find(parent.get(x)));
  for (const [a, b] of m.EDGES) {
    if (failed.has(a) || failed.has(b)) continue;
    parent.set(find(a), find(b));
  }
  return find("A") === find("B");
}

const subsets = [];
for (let mask = 0; mask < 1 << ids.length; mask++) subsets.push(new Set(ids.filter((_, i) => mask & (1 << i))));

test("datagram connection is alive exactly when A and B stay connected", () => {
  for (const failed of subsets) {
    const s = m.status(m.INITIAL_CIRCUIT, failed);
    assert.equal(s.datagram.alive, connected(failed), [...failed].join(","));
    if (s.datagram.alive) {
      const route = s.datagram.route;
      assert.equal(route[0], "A");
      assert.equal(route.at(-1), "B");
      for (const n of route) assert.ok(!failed.has(n));
      for (let i = 0; i + 1 < route.length; i++) {
        assert.ok(m.EDGES.some(([a, b]) => (a === route[i] && b === route[i + 1]) || (b === route[i] && a === route[i + 1])));
      }
    }
  }
});

test("circuit is alive exactly when every node on its path is up, for every possible circuit", () => {
  const circuits = new Map();
  for (const failed of subsets) {
    const p = m.shortestPath(failed);
    if (p) circuits.set(p.join(), p);
  }
  assert.ok(circuits.size >= 5);
  for (const circuit of circuits.values()) {
    for (const failed of subsets) {
      const s = m.status(circuit, failed);
      assert.equal(s.circuit.alive, circuit.every((n) => !failed.has(n)));
      // Fate sharing: the circuit never outlives the datagram connection.
      if (s.circuit.alive) assert.ok(s.datagram.alive);
    }
  }
});

test("shortest paths are shortest (checked against breadth-first distances by Floyd-Warshall)", () => {
  for (const failed of subsets) {
    const live = ids.filter((id) => !failed.has(id));
    const d = new Map(live.map((a) => [a, new Map(live.map((b) => [b, a === b ? 0 : Infinity]))]));
    for (const [a, b] of m.EDGES) if (!failed.has(a) && !failed.has(b)) d.get(a).set(b, 1), d.get(b).set(a, 1);
    for (const k of live) for (const i of live) for (const j of live) {
      const via = d.get(i).get(k) + d.get(k).get(j);
      if (via < d.get(i).get(j)) d.get(i).set(j, via);
    }
    const p = m.shortestPath(failed);
    if (p) assert.equal(p.length - 1, d.get("A").get("B"));
  }
});

test("survival counts match enumeration over gateway subsets", () => {
  const gws = m.GATEWAYS;
  for (let k = 1; k <= 4; k++) {
    let total = 0, dg = 0, vc = 0;
    for (const failed of subsets) {
      if (failed.has("A") || failed.has("B") || failed.size !== k) continue;
      total++;
      if (connected(failed)) dg++;
      if (m.INITIAL_CIRCUIT.every((n) => !failed.has(n))) vc++;
    }
    assert.deepEqual(m.survivalCounts(m.INITIAL_CIRCUIT, k), { total, datagram: dg, circuit: vc });
    assert.equal(total, m.choose(gws.length, k));
  }
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="fate-sharing-graph"/);
  assert.equal((html.match(/<svg/g) || []).length, 2, "wide and tall layouts");
  assert.equal((html.match(/class="fate-sharing-graph-node/g) || []).length, 2 * ids.length);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "every button starts disabled");
  assert.match(html, /4\/7/);
});

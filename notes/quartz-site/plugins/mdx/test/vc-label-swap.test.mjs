// Checks the virtual circuit figure: the note's example tables exactly, and
// on random sequences of circuit setups and teardowns, that VCIs are unique
// per link and lowest-free, that table lookups alone carry every circuit's
// packet to its destination, and that table rows grow with circuits.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/vc-label-swap/model.ts");
const r = await load("components/vc-label-swap/render.ts");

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

/** Every simple host-to-host path, by depth-first search over the links. */
function allPaths() {
  const out = [];
  const walk = (path) => {
    const last = path[path.length - 1];
    for (const n of m.neighbors(last)) {
      if (path.includes(n)) continue;
      if (m.node(n).kind === "host") out.push([...path, n]);
      else walk([...path, n]);
    }
  };
  for (const h of m.HOSTS) walk([h]);
  return out;
}
const PATHS = allPaths();

test("the example circuit reproduces the note's tables", () => {
  const net = m.example();
  const t = m.tables(net);
  assert.deepEqual(t.get("S1").map((x) => [x.inIf, x.inVci, x.outIf, x.outVci]), [[0, 3, 2, 12]]);
  assert.deepEqual(t.get("S2").map((x) => [x.inIf, x.inVci, x.outIf, x.outVci]), [[1, 12, 3, 5]]);
  assert.deepEqual(t.get("S3").map((x) => [x.inIf, x.inVci, x.outIf, x.outVci]), [[0, 5, 1, 7]]);
  const { hops, error } = m.forward(net, "A", 3);
  assert.equal(error, null);
  assert.deepEqual(hops.map((h) => h.vci), [3, 12, 5, 7]);
  assert.equal(hops.at(-1).to, "B");
});

test("every path the reader can build is accepted, and bad paths are refused", () => {
  assert.ok(PATHS.length > 20);
  for (const p of PATHS) assert.equal(m.pathError(p), null);
  assert.ok(m.pathError(["A", "S1", "S3", "B"]));
  assert.ok(m.pathError(["A", "S1", "B"]));
  assert.ok(m.pathError(["A", "S1", "S2", "S1", "A"]));
  assert.ok(m.pathError(["S1", "S2"]));
});

test("random setups and teardowns keep VCIs unique per link, lowest-free, and forwarding correct", () => {
  const random = rng(461);
  for (let trial = 0; trial < 200; trial++) {
    let net = random() < 0.5 ? m.example() : { circuits: [], next: 1 };
    for (let step = 0; step < 30; step++) {
      if (net.circuits.length && (random() < 0.3 || net.circuits.length >= m.MAX_CIRCUITS)) {
        net = m.teardown(net, net.circuits[Math.floor(random() * net.circuits.length)].id);
        continue;
      }
      const path = PATHS[Math.floor(random() * PATHS.length)];
      // Lowest free, computed independently from the live circuits before setup.
      const expected = path.slice(1).map((n, i) => {
        const used = new Set();
        for (const c of net.circuits) {
          for (let k = 1; k < c.path.length; k++) {
            const same = (c.path[k - 1] === path[i] && c.path[k] === n) || (c.path[k] === path[i] && c.path[k - 1] === n);
            if (same) used.add(c.vcis[k - 1]);
          }
        }
        let v = 1;
        while (used.has(v)) v++;
        return v;
      });
      const res = m.setup(net, path);
      assert.ok(res.ok, res.why);
      assert.deepEqual(res.circuit.vcis, expected);
      net = res.net;

      // No (link, VCI) pair is used twice.
      const seen = new Set();
      for (const c of net.circuits) {
        for (let k = 1; k < c.path.length; k++) {
          const key = `${m.linkBetween(c.path[k - 1], c.path[k])}:${c.vcis[k - 1]}`;
          assert.ok(!seen.has(key), `duplicate ${key}`);
          seen.add(key);
        }
      }
      // Following the tables from each source reaches the circuit's destination.
      for (const c of net.circuits) {
        const { hops, error } = m.forward(net, c.path[0], c.vcis[0]);
        assert.equal(error, null);
        assert.deepEqual([hops[0].from, ...hops.map((h) => h.to)], c.path);
        assert.deepEqual(hops.map((h) => h.vci), c.vcis);
      }
      // Rows equal the sum of the circuits' switch hops; datagram rows stay fixed.
      const rows = [...m.tables(net).values()].reduce((n, x) => n + x.length, 0);
      assert.equal(rows, net.circuits.reduce((n, c) => n + c.path.length - 2, 0));
      assert.equal(m.datagramRows(), 16);
    }
  }
});

test("a VCI freed by teardown is reused by the next circuit on that link", () => {
  let net = { circuits: [], next: 1 };
  for (let i = 0; i < 3; i++) net = m.setup(net, ["A", "S1", "S2", "S3", "B"]).net;
  assert.deepEqual(net.circuits.map((c) => c.vcis[0]), [1, 2, 3]);
  net = m.teardown(net, 2);
  const res = m.setup(net, ["A", "S1", "S4", "C"]);
  assert.deepEqual(res.circuit.vcis, [2, 1, 1]);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="vc-label-swap">/);
  for (const b of html.match(/<button[^>]*>/g)) assert.match(b, /disabled/);
  assert.match(html, /\(0, 3\)<\/span><span aria-hidden="true">→<\/span><span>\(2, 12\)/);
  assert.equal((html.match(/<svg/g) || []).length, 2);
});

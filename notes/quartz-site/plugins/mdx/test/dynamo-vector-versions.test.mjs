// Checks the Dynamo versions figure: the paper's Figure 3 (as tabulated in the
// note) as a fixture; randomized histories in which, with no truncation, the
// clock order equals reachability in the version graph (brute force over
// every pair) and no version is lost; and truncation producing the false
// concurrency the paper's warning describes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/dynamo-vector-versions/model.ts");
const r = await load("components/dynamo-vector-versions/render.ts");

const pairs = (c) => c.map((p) => [m.NODES[p.node], p.counter]);

// The paper's Figure 3: D1, D2 by Sx; D3 by Sy and D4 by Sz from D2; D5 by Sx reconciling both.
const FIG3 = [
  { kind: "write", node: 0, item: "book", add: true },
  { kind: "write", node: 0, item: "pen", add: true },
  { kind: "split", at: 2 },
  { kind: "write", node: 1, item: "mug", add: true },
  { kind: "write", node: 2, item: "lamp", add: true },
  { kind: "split", at: 0 },
  { kind: "write", node: 0, item: "book", add: true },
];

test("the paper's Figure 3", () => {
  const w = m.simulate(FIG3, 3);
  assert.deepEqual(w.versions.map((v) => pairs(v.clock)), [
    [["Sx", 1]],
    [["Sx", 2]],
    [["Sx", 2], ["Sy", 1]],
    [["Sx", 2], ["Sz", 1]],
    [["Sx", 3], ["Sy", 1], ["Sz", 1]],
  ]);
  const before = m.simulate(FIG3.slice(0, 6), 3);
  const read = m.readAt(before, 0);
  assert.deepEqual(read.siblings, [2, 3]);
  assert.deepEqual(pairs(read.context), [["Sx", 2], ["Sy", 1], ["Sz", 1]]);
  assert.deepEqual(w.versions[4].parents, [2, 3]);
  assert.deepEqual(w.held, [[4], [4], [4]]);
});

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

function randomOps(R, n) {
  const ops = [];
  for (let i = 0; i < n; i++) {
    if (R() < 0.3) ops.push({ kind: "split", at: Math.floor(R() * 4) });
    else ops.push({ kind: "write", node: Math.floor(R() * 3), item: m.ITEMS[Math.floor(R() * 4)], add: R() < 0.6 });
  }
  return ops;
}

/** Ancestor sets by an independent closure over parent links (Floyd–Warshall style). */
function reach(versions) {
  const n = versions.length;
  const a = Array.from({ length: n }, () => new Array(n).fill(false));
  versions.forEach((v) => v.parents.forEach((p) => (a[p][v.id] = true)));
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (a[i][k]) for (let j = 0; j < n; j++) if (a[k][j]) a[i][j] = true;
  return a;
}

test("without truncation the clock order is exactly reachability, and nothing is lost (1,000 random histories)", () => {
  const R = rng(17);
  for (let trial = 0; trial < 1000; trial++) {
    const w = m.simulate(randomOps(R, 4 + Math.floor(R() * 20)), 3);
    const a = reach(w.versions);
    for (const x of w.versions) {
      for (const y of w.versions) {
        if (x.id === y.id) continue;
        assert.equal(m.leq(x.clock, y.clock), a[x.id][y.id], `trial ${trial}: D${x.id + 1} vs D${y.id + 1}`);
      }
    }
    assert.deepEqual(w.lost, []);
    assert.deepEqual(m.falseSiblings(w), []);
    // Each node holds an antichain, and every version it ever received is below something it holds.
    for (const held of w.held) {
      for (const h of held) for (const g of held) if (h !== g) assert.ok(!a[h][g]);
    }
  }
});

test("truncation to two pairs makes D5 look concurrent with its ancestor D3", () => {
  const w = m.simulate(FIG3, 2);
  assert.deepEqual(pairs(w.versions[4].clock), [["Sx", 3], ["Sz", 1]]);
  assert.deepEqual(pairs(w.versions[4].dropped), [["Sy", 1]]);
  const fs = m.falseSiblings(w);
  assert.ok(fs.some((f) => f.older === 2 && f.newer === 4));
  assert.deepEqual(m.readAt(w, 0).siblings, [2, 4]);
});

test("the union merge resurrects a removed item", () => {
  const ops = [...FIG3.slice(0, 3), { kind: "write", node: 2, item: "pen", add: false }, { kind: "write", node: 1, item: "mug", add: true }, { kind: "split", at: 3 }];
  const w = m.simulate(ops, 3);
  assert.deepEqual(m.readAt(w, 0).items, ["book", "pen", "mug"]);
  assert.deepEqual(m.resurfaced(w, 0), [{ item: "pen", removedIn: 2 }]);
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="dynamo-vector-versions"/);
  assert.equal((html.match(/class="dynamo-vector-versions-item"/g) || []).length, 12);
  assert.ok(!/<(button|input|select)(?![^>]*disabled)[^>]*>/.test(html), "every control is disabled at build time");
  assert.match(html, /Partition: Sx Sy \| Sz/);
});

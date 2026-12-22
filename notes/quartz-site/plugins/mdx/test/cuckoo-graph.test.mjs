// Checks the cuckoo table against an independent criterion: an insertion
// succeeds exactly when, in the cuckoo graph of the placed keys plus the new
// one, every connected component has no more edges than vertices (computed
// here with a separate union-find). Also checks the table's invariants and
// that the first failure comes near load 1/2 as the tables grow.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/cuckoo-graph/model.ts");
const r = await load("components/cuckoo-graph/render.ts");

/** Every component has edges <= vertices, by union-find with per-root counts. */
function placeable(edges, nv) {
  const parent = Array.from({ length: nv }, (_, i) => i);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const ev = new Map();
  for (const [a, b] of edges) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  }
  const verts = new Map();
  for (let v = 0; v < nv; v++) verts.set(find(v), (verts.get(find(v)) ?? 0) + 1);
  for (const [a] of edges) ev.set(find(a), (ev.get(find(a)) ?? 0) + 1);
  for (const [root, e] of ev) if (e > verts.get(root)) return false;
  return true;
}

function checkInvariants(t) {
  const seen = new Set();
  t.slots.forEach((k, v) => {
    if (k === null) return;
    assert.ok(!seen.has(k), `${k} twice`);
    seen.add(k);
    assert.ok(m.ends(t, k).includes(v), `${k} sits in one of its two slots`);
  });
  for (const k of t.keys) assert.equal(seen.has(k), !t.unplaced.includes(k), `${k} placed iff not unplaced`);
}

test("insertion succeeds iff every component of placed keys + new key has edges <= vertices", () => {
  let successes = 0;
  let failures = 0;
  for (const size of [8, 16, 64]) {
    for (let seed = 1; seed <= 60; seed++) {
      let t = m.empty(seed, size);
      for (let i = 0; i < 2 * size; i++) {
        const key = `x${seed}-${i}`;
        const placed = t.keys.filter((k) => !t.unplaced.includes(k));
        const expect = placeable([...placed, key].map((k) => m.ends(t, k)), 2 * size);
        const res = m.insert(t, key);
        assert.equal(res.ok, expect, `size ${size} seed ${seed} key ${i}`);
        if (res.ok) successes++;
        else failures++;
        t = res.table;
        checkInvariants(t);
      }
    }
  }
  assert.ok(successes > 1000 && failures > 1000, `${successes} successes, ${failures} failures`);
});

test("deletion retries waiting keys, and a rehash reinserts every key", () => {
  for (let seed = 1; seed <= 40; seed++) {
    let t = m.empty(seed, 16);
    for (let i = 0; i < 20; i++) t = m.insert(t, `k${i}`).table;
    for (let i = 0; i < 6; i++) {
      const placed = t.slots.filter((k) => k !== null);
      t = m.remove(t, placed[(i * 7) % placed.length]);
      checkInvariants(t);
      // Whatever still waits cannot be placed now.
      const done = t.keys.filter((k) => !t.unplaced.includes(k));
      for (const k of t.unplaced) assert.equal(placeable([...done, k].map((x) => m.ends(t, x)), 32), false);
    }
    const re = m.rehash(t, seed + 100);
    assert.deepEqual(re.keys, t.keys);
    checkInvariants(re);
  }
});

test("components: states follow edges versus vertices, and lookups take two probes", () => {
  const t = m.opening(40);
  const { list } = m.components(t);
  assert.equal(list.reduce((s, c) => s + c.vertices, 0), 128);
  assert.equal(list.reduce((s, c) => s + c.edges, 0), 40);
  for (const c of list) assert.equal(c.state, c.edges < c.vertices ? "tree" : c.edges === c.vertices ? "cycle" : "over");
  for (const k of t.keys) {
    const [a, b] = m.ends(t, k);
    assert.ok(a < 64 && b >= 64);
    assert.ok(t.slots[a] === k || t.slots[b] === k);
  }
});

test("the first failed insertion comes near load 1/2, closer as the tables grow", () => {
  const firstFailure = (size, runs) => {
    let sum = 0;
    for (let seed = 1; seed <= runs; seed++) {
      let t = m.empty(seed, size);
      let i = 0;
      for (;;) {
        const res = m.insert(t, `y${i++}`);
        t = res.table;
        if (!res.ok) break;
      }
      sum += (i - 1) / (2 * size);
    }
    return sum / runs;
  };
  const small = firstFailure(64, 200);
  const big = firstFailure(8192, 12);
  assert.ok(small > 0.45 && small < 0.7, `64 slots per table: ${small}`);
  assert.ok(Math.abs(big - 0.5) < Math.abs(small - 0.5), `${big} vs ${small}`);
  assert.ok(Math.abs(big - 0.5) < 0.04, `8192 slots per table: ${big}`);
});

test("render returns the opening table with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="cuckoo-graph">/);
  for (const name of ["key"]) assert.match(html, new RegExp(`name="${name}"[^>]*disabled`));
  for (const name of ["insert", "next", "eight", "rehash", "clear"]) assert.match(html, new RegExp(`name="${name}" disabled`));
  assert.equal((html.match(/class="cuckoo-graph-slot[ "]/g) ?? []).length, 128);
  assert.equal((html.match(/class="cuckoo-graph-edge[ "]/g) ?? []).length, 40);
  assert.doesNotMatch(html, /tabindex="0"/);
  assert.match(html, /Load <strong>0\.31<\/strong>/);
});

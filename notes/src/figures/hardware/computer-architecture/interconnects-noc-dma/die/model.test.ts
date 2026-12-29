// The model against sums done by hand, the counts of mesh_load.py
// (mesh-checks.txt), and a search of the dependency graph.
import assert from "node:assert/strict";
import { test } from "node:test";
import { K, PLACES, chain, head, loads, ring, route, step, tile } from "./model.ts";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const most = (place: string, how = {}) => loads(PLACES[place], how).most;

test("top row by hand: 4 controllers x 32 tiles x 5 / 8, and 2 of requests", () => {
  const l = loads(PLACES.row);
  const middle = tile(3, 0) * 4;
  near(l.reply[middle], (4 * 32 * 5) / 8);
  near(l.request[middle], 2);
  near(l.most, 82);
  assert.equal(l.busiest, middle);
  const below = tile(3, 1) * 4;
  near(l.reply[below] + l.request[below], 2);
  near(l.port, 39.375);
});

test("the other arrangements, as mesh_checks.py counts them", () => {
  const rows: Array<[string, number, number, number, number]> = [
    ["row", 82, 35, 35, 35],
    ["column", 35, 96, 82, 96],
    ["spread", 35.875, 35, 35.875, 35],
    ["edges", 46.25, 36, 35.5, 36],
    ["staggered", 51.875, 35, 35.5, 35],
  ];
  for (const [p, a, b, c, d] of rows) {
    near(most(p), a);
    near(most(p, { turned: true }), b);
    near(most(p, { write: true }), c);
    near(most(p, { write: true, turned: true }), d);
  }
});

test("flits times hops: the links carry exactly what the routes add up to", () => {
  const l = loads(PLACES.spread, { turned: true });
  let hops = 0;
  for (let t = 0; t < K * K; t++) for (const c of PLACES.spread) hops += route(t, c, true).length;
  near(l.request.reduce((a, b) => a + b), hops / 8);
  near(l.reply.reduce((a, b) => a + b), (hops * 5) / 8);
});

function graph(controllers: number[]): Map<number, Set<number>> {
  const after = new Map<number, Set<number>>();
  for (let t = 0; t < K * K; t++)
    for (const c of controllers)
      for (const r of [route(t, c, true), route(c, t, false)])
        for (let i = 1; i < r.length; i++) after.set(r[i - 1], (after.get(r[i - 1]) ?? new Set()).add(r[i]));
  return after;
}

/** Peel links that wait for nothing; a ring is what can't be peeled. */
function peel(after: Map<number, Set<number>>): boolean {
  const left = new Map([...after].map(([k, v]) => [k, new Set(v)]));
  for (let go = true; go; ) {
    go = false;
    for (const [k, v] of left) {
      for (const n of v) if (!left.has(n)) v.delete(n);
      if (!v.size) go = left.delete(k);
    }
  }
  return left.size > 0;
}

test("a ring is shown exactly when the graph has one, and every step of it is real", () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  let rings = 0;
  for (let i = 0; i < 300; i++) {
    const cs = new Set<number>();
    while (cs.size < 8) cs.add(rnd(3) ? tile(rnd(K), rnd(2) * 7) : rnd(K * K));
    const places = [...cs];
    const after = graph(places);
    const r = ring(places);
    assert.equal(!!r, peel(after), places.join());
    if (!r) continue;
    rings++;
    r.links.forEach((l, j) => {
      const next = r.links[(j + 1) % r.links.length];
      assert.ok(after.get(l)?.has(next));
      assert.equal(head(l), next >> 2);
    });
    for (const c of r.corners) {
      const path = route(c.from, c.to, c.kind === "request");
      assert.equal(path.indexOf(c.waits), path.indexOf(c.holds) + 1);
      assert.ok(path.includes(c.holds));
      assert.ok(places.includes(c.kind === "request" ? c.to : c.from));
    }
  }
  assert.ok(rings > 50 && rings < 290, `${rings}`);
});

test("the opening ring: four links around the middle", () => {
  const r = ring(PLACES.edges)!;
  assert.deepEqual(r.links, [tile(3, 3) * 4, tile(4, 3) * 4 + 1, tile(4, 4) * 4 + 2, tile(3, 4) * 4 + 3]);
  for (const p of ["row", "column", "spread", "staggered", "three"]) assert.equal(ring(PLACES[p]), null);
});

test("three moves break the ring between two edges, and no two do", () => {
  const same = PLACES.three.filter((c) => PLACES.edges.includes(c)).length;
  assert.equal(8 - same, 3);
  for (let i = 0; i < 8; i++)
    for (let j = i + 1; j < 8; j++)
      for (let s = 0; s < K; s++)
        for (let t = 0; t < K; t++) {
          // Only the column matters to a ring; row 3 is free.
          const moved = PLACES.edges.with(i, tile(s, 3)).with(j, tile(t, 4));
          assert.ok(ring(moved));
        }
});

test("moving a controller skips the others and stops at the edge", () => {
  assert.deepEqual(step(PLACES.row, 0, 1, 0), PLACES.row);
  assert.equal(step(PLACES.row, 2, 0, 1)[2], tile(2, 1));
  assert.equal(step([tile(0, 0), tile(1, 0)], 0, 1, 0)[0], tile(2, 0));
  assert.deepEqual(step([tile(0, 0)], 0, -1, 0), [tile(0, 0)]);
});

test("the chain drawn where there is no ring is the longest one", () => {
  for (const p of ["three", "staggered", "spread", "row"]) {
    const after = graph(PLACES[p]);
    const c = chain(PLACES[p], false);
    for (let i = 1; i < c.length; i++) {
      assert.ok(after.get(c[i - 1])?.has(c[i]));
      assert.equal(head(c[i - 1]), c[i] >> 2);
    }
    // Another way to the length: rounds of dropping every link that waits for nothing.
    let left = new Set([...after].flatMap(([k, v]) => [k, ...v]));
    let rounds = 0;
    while (left.size) {
      const kept = [...left].filter((l) => [...(after.get(l) ?? [])].some((n) => left.has(n)));
      assert.ok(kept.length < left.size);
      left = new Set(kept);
      rounds++;
    }
    assert.equal(c.length, rounds, p);
  }
  assert.ok(chain(PLACES.edges, true).length > 0);
});

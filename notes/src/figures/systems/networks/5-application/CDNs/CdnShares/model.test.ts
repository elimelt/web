import assert from "node:assert/strict";
import { test } from "node:test";
import { PLACES, RATES, REGIONS, hits, shares } from "./model.ts";
import { columnsHtml, render } from "./render.ts";

/** mulberry32 */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Plays out n requests one by one, each cache a Map of when its copy left the origin. */
function play(perDay: number, places: number, regional: boolean, n: number) {
  const next = random(places * 31 + perDay);
  const [edge, region] = [new Map<number, number>(), new Map<number, number>()];
  const out = { edge: 0, region: 0, origin: 0 };
  let now = 0;
  const fresh = (left: number | undefined) => left !== undefined && now - left < 1;
  for (let i = -n / 10; i < n; i++) {
    now += -Math.log(1 - next()) / perDay;
    const p = Math.floor(next() * places);
    let by: keyof typeof out = "edge";
    if (!fresh(edge.get(p))) {
      const r = p % REGIONS;
      by = regional && fresh(region.get(r)) ? "region" : "origin";
      if (by === "origin") region.set(r, now);
      edge.set(p, regional ? region.get(r)! : now);
    }
    if (i >= 0) out[by]++;
  }
  return { edge: out.edge / n, region: out.region / n, origin: out.origin / n };
}

test("the shares match requests played out one by one", () => {
  for (const perDay of RATES) for (const places of PLACES) for (const regional of [false, true]) {
    const [exact, played] = [shares(perDay, places, regional), play(perDay, places, regional, 60000)];
    for (const by of ["edge", "region", "origin"] as const) {
      assert.ok(Math.abs(exact[by] - played[by]) < 0.015, `${perDay} ${places} ${regional} ${by}: ${exact[by]} ${played[by]}`);
    }
    assert.ok(Math.abs(exact.edge + exact.region + exact.origin - 1) < 1e-12);
  }
});

test("the numbers the text quotes", () => {
  const p = (x: number) => Math.round(100 * x);
  assert.equal(p(hits(3)), 75);
  assert.equal(p(shares(100, 1, false).edge), 99);
  assert.equal(p(shares(100, 300, false).edge), 25);
  assert.equal(p(shares(100, 300, false).origin), 75);
  assert.equal(p(shares(10000, 300, false).edge), 97);
  // From ten edges up the origin's share stays the same, and the edges answer less than without the second row.
  for (const n of PLACES.filter((n) => n >= REGIONS)) assert.equal(p(shares(100, n, true).origin), 9);
  assert.deepEqual([p(shares(100, 1, true).origin), p(shares(100, 3, true).origin)], [1, 3]);
  assert.equal(p(shares(100, 300, true).edge), 16);
});

test("the regional key shows only when there is something green", () => {
  assert.match(render({ perDay: 100, regional: false }), /data-part="region-key" hidden/);
  assert.doesNotMatch(render({ perDay: 100, regional: true }), /region-key" hidden/);
});

test("every state draws", () => {
  for (const r of RATES) for (const regional of [false, true]) assert.ok(!/NaN|undefined/.test(columnsHtml(r, regional)));
  assert.match(render(), /25%/);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import reference from "../../../../../../../content/systems/networks/3-network/routing-experiments/abilene_spf.json" with { type: "json" };
import { COSTS, NAMES, sweep } from "./model.ts";
import { readout, views } from "./render.ts";

const id = (name: string) => NAMES.indexOf(name);

test("link costs and every router's routes agree with dijkstra.py", () => {
  assert.deepEqual(COSTS, reference.costs);
  NAMES.forEach((name, source) => {
    const last = sweep(source).at(-1)!;
    const want = (reference.routes as unknown as Record<string, Record<string, [number, string | null]>>)[name];
    NAMES.forEach((n, v) => {
      const e = last.best[v]!;
      assert.deepEqual([e.cost, e.first === null ? null : NAMES[e.first]], want[n]);
    });
  });
});

test("routers become final in order of cost and never change after; all fits the axis", () => {
  NAMES.forEach((_, source) => {
    const steps = sweep(source);
    assert.equal(steps.length, NAMES.length);
    steps.forEach((s, k) => {
      for (const later of steps.slice(k)) assert.deepEqual(later.best[s.router], s.best[s.router]);
      if (k) assert.ok(s.best[s.router]!.cost >= steps[k - 1].best[steps[k - 1].router]!.cost);
      for (const e of s.best) assert.ok(!e || e.cost < 520);
    });
  });
});

test("a router reached over one link is called direct, not a way via itself", () => {
  NAMES.forEach((_, source) => {
    for (let k = 1; k <= NAMES.length; k++) {
      const { rows } = views({ source, k });
      for (const [, name, how] of rows.matchAll(/<strong>([^<]+)<.*?<span>([^<]+)<\/span><\/em>/g)) assert.notEqual(how, `via ${name}`);
    }
  });
  assert.match(views({ source: id("Los Angeles"), k: 9 }).rows, /<b>221<\/b> <span>direct</);
});

test("what the text says: New York from Los Angeles", () => {
  const steps = sweep(id("Los Angeles"));
  assert.equal(readout(steps[8]), "Chicago is final at 390. It finds New York at 390 + 114 = 504.");
  assert.equal(NAMES[steps[8].best[id("New York")]!.first!], "Sunnyvale");
  assert.equal(readout(steps[9]), "Washington is final at 421. It improves New York from 504 to 421 + 33 = 454.");
  assert.equal(NAMES[steps[9].best[id("New York")]!.first!], "Houston");
});

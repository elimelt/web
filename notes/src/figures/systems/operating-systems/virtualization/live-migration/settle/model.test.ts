import assert from "node:assert/strict";
import { test } from "node:test";
import { Copy, expected } from "../page-map/model.ts";
import { FIRST, PAGES, RANGE, outcome, parse, stale } from "./model.ts";
import { verdict } from "./render.ts";

test("both rates are equal where it settles, and the formula gives the stop there", () => {
  for (const writes of [9000, 12000, 20000]) {
    const o = outcome({ ...FIRST, writes });
    assert.ok(Math.abs(stale(writes, o.settles) - o.send) < 1e-6);
    assert.ok(Math.abs(o.shortest - o.settles / o.send) < 1e-9);
  }
});

test("a page-by-page copy meets the limit when the formula says", () => {
  for (const [writes, limit] of [[4000, 0.3], [8000, 0.3], [12000, 3], [12000, 5]]) {
    const o = outcome({ writes, link: 32, limit });
    const c = new Copy(writes, 5);
    while (c.left > o.allowed && c.t < 60) c.run(0.05);
    assert.ok(Math.abs(c.t - o.after!) < 0.06 * o.after! + 0.1, `${writes} ${limit}: ${c.t} against ${o.after}`);
    assert.ok(Math.abs(expected(writes, o.after!) - o.allowed) < 1);
  }
});

test("the outcomes the text names", () => {
  assert.equal(outcome(FIRST).shortest.toFixed(1), "2.5");
  assert.equal(outcome(FIRST).after, null);
  assert.equal(outcome(parse("link=40")).shortest.toFixed(1), "0.9");
  assert.equal(outcome(parse("link=48")).shortest, 0);
  assert.equal(outcome(parse("writes=8000")).shortest, 0);
  assert.equal(Math.round(outcome(parse("writes=8000")).after!), 23);
  assert.equal(Math.round(outcome(parse("limit=3")).after!), 13);
  assert.equal(outcome(parse("limit=2")).after, null);
  assert.equal(PAGES, 65536);
});

test("every setting of the sliders gives a finite outcome and a sentence", () => {
  for (let writes = RANGE.writes.min; writes <= RANGE.writes.max; writes += 500)
    for (let link = RANGE.link.min; link <= RANGE.link.max; link += 2)
      for (const limit of [0.1, 0.3, 2.5, 5]) {
        const o = outcome({ writes, link, limit });
        assert.ok(o.settles >= 0 && o.settles < PAGES && o.shortest >= 0);
        assert.ok(o.after === null || (o.after >= 0 && Number.isFinite(o.after)), JSON.stringify({ writes, link, limit, o }));
        assert.ok(!/NaN|undefined|Infinity/.test(verdict({ writes, link, limit })));
      }
});

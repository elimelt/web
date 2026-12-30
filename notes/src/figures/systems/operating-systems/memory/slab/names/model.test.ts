import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./pages.json" with { type: "json" };
import { DROPPED, NAMES, PAGES, STAYS, STEPS, inUse, pageByPage, pagesLeft } from "./model.ts";

test("pages left in the figure are the pages the kernel still had", () => {
  data.held.forEach((h, s) => assert.equal(pagesLeft(s), h, `step ${s}`));
});

test("numbers in the text", () => {
  assert.deepEqual([NAMES, PAGES.length], [2361, 114]);
  assert.deepEqual([DROPPED[23], PAGES.length - pagesLeft(23)], [1498, 23]);
  assert.equal(STEPS, 43);
  assert.equal(pagesLeft(STEPS), 77);
  assert.equal(Math.round((DROPPED[STEPS] / NAMES) * 100), 94);
  const ends = PAGES.map((p) => inUse(p, STEPS)).filter((n) => n > 0);
  assert.ok(ends.filter((n) => n <= 2).length > ends.length * 0.75);
  assert.equal(PAGES.flat().filter((s) => s === STAYS).length, NAMES - DROPPED[STEPS]);
  const held = (p: number, n: number) => Math.round((1 - (1 - p) ** n) * 100);
  assert.deepEqual([held(0.01, 21), held(0.05, 21)], [19, 66]);
  assert.ok(Math.abs(held(0.024, 28) - 50) <= 1);
});

test("going page by page never frees fewer pages", () => {
  for (let s = 0; s <= STEPS; s++) assert.ok(pageByPage(s) >= PAGES.length - pagesLeft(s));
  // The names in use stay whoever chooses, so in the end both come to the same pages.
  const can = PAGES.filter((p) => !p.includes(STAYS));
  assert.equal(can.length, 37);
  assert.equal(pageByPage(STEPS), 37);
  assert.equal(can.reduce((n, p) => n + inUse(p, 0), 0), 764);
});

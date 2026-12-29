import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CALLS, COLS, RECORDED, ROWS, SIZES, SLOW, TOGETHER_ROWS, WALLS, formula, random, scatter, slowPages } from "./model.ts";
import { render, stateHtml } from "./render.ts";

const counts = (wall: number[]) => SIZES.map((k) => slowPages(wall, k).length);

/** Counts pages by looking at every call of every page. */
const byHand = (wall: number[], size: number) => {
  let n = 0;
  for (let page = 0; page < CALLS / size; page++) {
    let slow = false;
    for (let c = 0; c < size; c++) if (wall.includes(page * size + c)) slow = true;
    if (slow) n++;
  }
  return n;
};

test("both walls hold the same 64 different calls' worth of slowness", () => {
  for (const wall of Object.values(WALLS)) {
    assert.equal(new Set(wall).size, SLOW);
    assert.ok(wall.every((c) => Number.isInteger(c) && c >= 0 && c < CALLS));
  }
  assert.equal(SLOW / CALLS, 0.01);
  assert.equal(COLS * ROWS, CALLS);
});

test("pages with a slow call, counted twice", () => {
  assert.deepEqual(counts(WALLS.scattered), [64, 62, 59, 47]);
  assert.deepEqual(counts(WALLS.together), [64, 48, 23, 6]);
  for (const wall of Object.values(WALLS)) for (const k of SIZES) assert.equal(slowPages(wall, k).length, byHand(wall, k));
});

test("the scattered wall is a typical one, and random walls average to the formula", () => {
  const sums = SIZES.map(() => 0);
  const n = 3000;
  for (let seed = 1; seed <= n; seed++) counts(scatter(seed)).forEach((c, i) => (sums[i] += c));
  SIZES.forEach((k, i) => {
    const pages = CALLS / k;
    assert.ok(Math.abs(sums[i] / n / pages - formula(k)) < 0.003, `k=${k}`);
    assert.ok(Math.abs(counts(WALLS.scattered)[i] / pages - formula(k)) < 0.01, `k=${k}`);
  });
  assert.equal(formula(64).toFixed(3), "0.474");
});

test("the generator is even enough", () => {
  const next = random(7);
  let sum = 0;
  for (let i = 0; i < 1e5; i++) sum += next();
  assert.ok(Math.abs(sum / 1e5 - 0.5) < 0.005);
});

test("the gathered wall has the recorded share of slow pages", () => {
  const url = new URL("../../../../../../content/systems/performance/tail-latency-fanout/fanout-figure.json", import.meta.url);
  const fig = JSON.parse(readFileSync(url, "utf8"));
  const { leaf, root } = fig.fanouts["64"] as Record<string, number[]>;
  const total = (h: number[]) => h.reduce((a, b) => a + b, 0);
  // The bin where 1% of server calls are left above, and the root requests above the same place in it.
  let above = 0;
  let bin = leaf.length;
  while (above + leaf[bin - 1] <= total(leaf) / 100) above += leaf[--bin];
  const part = (total(leaf) / 100 - above) / leaf[bin - 1];
  const roots = total(root.slice(bin)) + part * root[bin - 1];
  assert.ok(Math.abs(roots / total(root) - RECORDED) < 0.001, String(roots / total(root)));
  assert.equal(Math.round(RECORDED * ROWS), TOGETHER_ROWS);
});

test("the drawing says what it holds", () => {
  const html = render();
  assert.equal(html.match(/class="sw-slow"/g)?.length, SLOW);
  assert.match(html, /59 of 400/);
  assert.match(stateHtml("together", 64), /6 of 100/);
  assert.match(stateHtml("together", 64), /not recorded/);
});

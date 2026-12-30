import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { JOBS, LIMIT, anyDay, longDay, random, total } from "./model.ts";
import { WIDE, rows, strip } from "./render.ts";

const root = new URL("../../../../../../", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("content/math/probability/rare-events-experiments/figure.json", root), "utf8"));
const median = (x: number[]): number => x.sort((a, b) => a - b)[x.length >> 1];

test("overloaded days look like the reference's", () => {
  const next = random(11);
  const light = Array.from({ length: 4000 }, () => longDay("exponential", next));
  const heavy = Array.from({ length: 1200 }, () => longDay("heavy", next));
  for (const d of [...light, ...heavy]) assert.ok(d.length === JOBS && total(d) >= LIMIT - 1e-6 && Math.min(...d) > 0);
  assert.ok(Math.abs(light.map(total).reduce((a, b) => a + b, 0) / light.length - reference.exp_total) < 0.2);
  assert.ok(Math.abs(median(light.map((d) => Math.max(...d))) - reference.exp_big) < 0.2);
  assert.ok(Math.abs(median(heavy.map((d) => Math.max(...d))) - reference.heavy_big) < 6);
});

test("the odds printed over the strips", () => {
  assert.equal(Number((1 / reference.exponential).toPrecision(2)), 170_000);
  assert.equal(Number((1 / reference.heavy).toPrecision(2)), 590);
  const next = random(12);
  let long = 0;
  for (let i = 0; i < 60_000; i++) if (total(anyDay("heavy", next)) >= LIMIT) long++;
  assert.ok(Math.abs(long - 60_000 * reference.heavy) < 45, `${long}`);
});

test("strips stay on the drawing and cover the day", () => {
  const s = strip([10, 200, 5, 100]);
  assert.equal(s.label, "200");
  assert.equal(s.total, "315");
  const ends = [...(s.odd + s.even + s.longest).matchAll(/H([\d.]+)V/g)].map((m) => Number(m[1]));
  assert.equal(Math.max(...ends), WIDE);
  assert.doesNotMatch(rows("heavy", 3) + rows("exponential", 3), /NaN|undefined|Infinity/);
});

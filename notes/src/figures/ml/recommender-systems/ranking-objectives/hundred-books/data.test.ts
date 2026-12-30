import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { half, short } from "./render.ts";

test("the drawing the text describes", () => {
  assert.equal(data.push.length, 100);
  assert.deepEqual(data.push, [...data.push].sort((a, b) => b - a));
  assert.equal(half(data.push), 13);
  // The slow way: every prefix summed again.
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  assert.equal(data.push.findIndex((_, k) => 2 * sum(data.push.slice(0, k + 1)) >= sum(data.push)) + 1, 13);
  assert.deepEqual(data.later, [1]);
  assert.equal(short(data.titles[1]), "The Lost Symbol");
  for (const t of ["Angels & Demons", "The Da Vinci Code"]) assert.ok(data.others.some((o) => o.startsWith(t)));
});

test("the shares over all three runs", () => {
  const runs = JSON.parse(readFileSync("content/ml/recommender-systems/ranking-objectives-experiments/bpr-pushes.json", "utf8"));
  const mean = (key: string) => runs.reduce((s: number, r: { log: Record<string, number>[] }) => s + r.log.at(-1)![key], 0) / runs.length;
  assert.equal(runs.length, 3);
  assert.equal(Math.round(1 / mean("share_carrying_half")), 10);
  assert.equal(Math.round(1 / mean("later_read_top1pct")), 26);
  assert.equal(Math.round(1 / mean("later_read_all") / 10), 43);
});

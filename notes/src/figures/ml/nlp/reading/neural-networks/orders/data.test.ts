import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { render, rows, type Orders } from "./render.ts";

const file = new URL("../../../../../../../content/ml/nlp/reading/neural-networks-experiments/letters.json", import.meta.url);
const all = JSON.parse(readFileSync(file, "utf8"));
const data = all.eir as Orders;

test("six orders, each a whole", () => {
  const rs = rows(data);
  assert.equal(rs.length, 6);
  for (const r of rs) {
    assert.equal([...r.order].sort().join(""), "eir");
    assert.ok(Math.abs(r.next.reduce((s, [, p]) => s + p, 0) - 1) < 1e-9);
  }
  assert.equal((render(data).match(/no-row/g) ?? []).length, 6);
});

test("the losses in the text", () => {
  const mean = all.nets.map((r: { nats: number[] }) => (r.nats.reduce((s, n) => s + n) / r.nats.length).toFixed(2));
  assert.deepEqual(mean, ["2.70", "2.25", "2.42", "1.93", "2.39", "2.21"]);
  assert.deepEqual(all.nets.map((r: { numbers: number }) => r.numbers), [2145, 4225, 11601, 15697, 15701, 102497]);
  const best = Object.values(all.tables).map((t) => Math.min(...Object.values(t as Record<string, number>)).toFixed(2));
  assert.deepEqual(best, ["2.18", "1.79"]);
});

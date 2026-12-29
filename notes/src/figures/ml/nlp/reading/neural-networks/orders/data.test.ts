import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { render, rows, type Orders } from "./render.ts";

const file = new URL("../../../../../../../content/ml/nlp/reading/neural-networks-experiments/letters.json", import.meta.url);
const data = JSON.parse(readFileSync(file, "utf8")).eir as Orders;

test("six orders, each a whole", () => {
  const rs = rows(data);
  assert.equal(rs.length, 6);
  for (const r of rs) {
    assert.equal([...r.order].sort().join(""), "eir");
    assert.ok(Math.abs(r.next.reduce((s, [, p]) => s + p, 0) - 1) < 1e-9);
  }
  assert.equal((render(data).match(/no-row/g) ?? []).length, 6);
});

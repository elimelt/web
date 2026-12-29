import assert from "node:assert/strict";
import { test } from "node:test";
import { COLUMNS, FROM, TO, arrange, columnStats, generate, sortBy, sortOrder, varint, type Column } from "./model.ts";

const t = generate();
const SMALLEST: Column[] = ["l_returnflag", "l_linestatus", "l_shipinstruct", "l_shipmode", "l_quantity", "l_orderkey", "l_shipdate"];

test("the table is the one join-experiments/tpch_gen.py makes", () => {
  assert.equal(t.rows, 60_105);
  assert.equal(t.values.l_orderkey.length, 15_000);
  assert.equal(t.values.l_returnflag.length, 3);
});

test("rows come out in the order a comparison sort gives", () => {
  for (const order of [[...COLUMNS], SMALLEST, sortBy(COLUMNS, "l_shipdate")]) {
    const perm = sortOrder(t, order);
    const ref = Array.from({ length: t.rows }, (_, i) => i).sort((a, b) => {
      for (const c of order) if (t.codes[c][a] !== t.codes[c][b]) return t.codes[c][a] - t.codes[c][b];
      return a - b;
    });
    assert.deepEqual([...perm], ref);
  }
});

test("runs, encoded and decoded", () => {
  const perm = sortOrder(t, SMALLEST);
  for (const c of COLUMNS) {
    const col = [...perm].map((i) => t.codes[c][i]);
    const runs = col.filter((v, i) => i === 0 || v !== col[i - 1]).length;
    assert.equal(columnStats(t, c, perm).runs, runs);
  }
  assert.deepEqual([varint(127), varint(128), varint(16_383), varint(16_384)], [1, 2, 2, 3]);
});

test("one more stable sort is the same as putting the column first", () => {
  const before = sortOrder(t, COLUMNS);
  const again = [...before].sort((a, b) => t.codes.l_shipmode[a] - t.codes.l_shipmode[b]);
  assert.deepEqual([...sortOrder(t, sortBy(COLUMNS, "l_shipmode"))], again);
});

test("numbers quoted in the note", () => {
  const at = (order: Column[]) => arrange(t, order, 240);
  const loaded = at([...COLUMNS]);
  const small = at(SMALLEST);
  const date = at(["l_shipdate", "l_returnflag", "l_shipinstruct", "l_shipmode", "l_quantity", "l_orderkey", "l_linestatus"]);
  const both = at(["l_returnflag", "l_shipdate", "l_linestatus", "l_shipinstruct", "l_shipmode", "l_quantity", "l_orderkey"]);
  console.log([loaded, small, date, both].map((o) => [o.bytes, o.found.read]).join(" | "));
  assert.equal(TO - FROM, 30);
  assert.equal(loaded.found.rows, [...t.codes.l_shipdate].filter((c) => +t.values.l_shipdate[c] >= FROM && +t.values.l_shipdate[c] < TO).length);
});

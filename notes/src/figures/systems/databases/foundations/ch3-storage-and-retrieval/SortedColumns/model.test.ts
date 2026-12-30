import assert from "node:assert/strict";
import { test } from "node:test";
import { COLUMNS, FROM, TO, arrange, columnStats, generate, sortBy, sortOrder, varint, type Column } from "./model.ts";

const t = generate();
const FEWEST: Column[] = ["l_linestatus", "l_returnflag", "l_shipinstruct", "l_shipmode", "l_quantity", "l_shipdate", "l_orderkey"];

test("the table is the one join-experiments/tpch_gen.py makes", () => {
  assert.equal(t.rows, 60_105);
  assert.equal(t.values.l_orderkey.length, 15_000);
  assert.equal(t.values.l_returnflag.length, 3);
});

test("rows come out in the order a comparison sort gives", () => {
  for (const order of [[...COLUMNS], FEWEST, sortBy(COLUMNS, "l_shipdate")]) {
    const perm = sortOrder(t, order);
    const ref = Array.from({ length: t.rows }, (_, i) => i).sort((a, b) => {
      for (const c of order) if (t.codes[c][a] !== t.codes[c][b]) return t.codes[c][a] - t.codes[c][b];
      return a - b;
    });
    assert.deepEqual([...perm], ref);
  }
});

test("runs, encoded and decoded", () => {
  const perm = sortOrder(t, FEWEST);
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
  const small = at(FEWEST);
  const date = at(sortBy(FEWEST, "l_shipdate"));
  // The numbers in the text. That no order beats the last: results-column-orders.txt.
  // Bytes, and blocks that hold a row of the month.
  assert.deepEqual([loaded, small, date].map((o) => [o.bytes, o.found.read]), [[236_595, 218], [203_503, 120], [197_284, 4]]);
  const rest = date.columns.filter((c) => !["l_shipdate", "l_orderkey"].includes(c.column));
  assert.deepEqual([rest.reduce((a, c) => a + c.raw, 0), date.columns[1].raw, date.columns[1].bytes], [105_187, 90_158, 6293]);
  assert.equal(TO - FROM, 30);
  assert.equal(loaded.found.rows, [...t.codes.l_shipdate].filter((c) => +t.values.l_shipdate[c] >= FROM && +t.values.l_shipdate[c] < TO).length);
});

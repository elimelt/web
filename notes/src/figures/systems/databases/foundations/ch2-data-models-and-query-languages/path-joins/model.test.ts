import assert from "node:assert/strict";
import { test } from "node:test";
import { reference, runSql } from "../reference.ts";
import { CHAINS, MOST, found, sql } from "./model.ts";

const ref = reference();

test("each chain is the one in the places table", () => {
  const up = new Map<string, string | null>(ref.places);
  for (const { places } of CHAINS) places.forEach((p, i) => assert.equal(up.get(p), places[i + 1] ?? null));
});

test("the query shown, run by SQLite, finds the users the figure marks", () => {
  const all = Array.from({ length: MOST + 1 }, (_, i) => i);
  runSql(all.map(sql)).forEach((rows, up) => {
    assert.deepEqual(rows.flat().sort(), found(up).sort(), `${up} up`);
    assert.deepEqual(found(up).sort(), ref.joins[up]);
  });
  for (const up of all) for (const line of sql(up).split("\n")) assert.ok(line.length < 50, line);
});

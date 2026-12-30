import assert from "node:assert/strict";
import { test } from "node:test";
import results from "../../../../../../../content/systems/distributed-systems/scaling/sharding-experiments/results.json" with { type: "json" };
import costs from "../../../../../../../content/systems/distributed-systems/scaling/sharding-experiments/move-costs.json" with { type: "json" };
import data from "../../../../../../../content/systems/distributed-systems/scaling/sharding-experiments/shard-table-data.json" with { type: "json" };
import { COPIES, MOST, TOP, table } from "./model.ts";

const ring = data.useful_ring;

test("the curves agree with the recorded experiment at 32 servers", () => {
  const recorded = results.e3.table.find((t) => t.entries === 2048)!;
  assert.ok(Math.abs(table(0)[31] - 32 / recorded.lpt_req_peak_test) < 0.001);
  // Means of a ratio and of its inverse differ a little.
  const r = results.e3.ring.find((t) => t.points === 256)!;
  assert.ok(Math.abs(ring[31] - 32 / r.req_peak.mean) < 0.3);
});

test("no curve does more work than its servers, nor more than its hottest key allows", () => {
  for (const c of COPIES) table(c).forEach((u, i) => assert.ok(u <= i + 1.001));
  // The hottest key had 5.94% of the second half's requests.
  assert.ok(Math.max(...table(0)) <= 1 / results.trace.hottest_share_second_half);
});

test("the numbers in the text", () => {
  assert.equal(table(0)[31].toFixed(1), "16.8");
  // The first count of servers from which nothing changes.
  const flat = table(0).findIndex((_, i, a) => a.slice(i).every((u) => u === a[i]));
  assert.equal(flat + 1, 19);
  assert.equal(table(1)[31].toFixed(1), "28.2");
  assert.equal(table(1)[MOST - 1].toFixed(1), "31.5");
  assert.equal(ring[31].toFixed(1), "11.4");
  // Mending the table shard by shard against filling it afresh, the hottest key copied.
  const { mended, fresh } = costs.mended;
  assert.ok(Math.abs(fresh.work - table(1)[31]) < 0.001);
  assert.deepEqual([mended.shards_moved, Math.round(mended.keys_moved * 100), Math.round(mended.work)], [139, 7, 27]);
  assert.equal(Math.round(fresh.keys_moved * 100), 97);
  assert.equal((TOP[0] * 100).toFixed(1), "5.9");
  assert.equal((TOP[1] * 100).toFixed(1), "3.2");
});

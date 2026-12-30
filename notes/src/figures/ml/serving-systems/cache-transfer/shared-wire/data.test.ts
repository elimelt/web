import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };

const file = new URL("../../../../../../content/ml/serving-systems/cache-transfer-experiments/shared_wire.json", import.meta.url);
const all = JSON.parse(readFileSync(file, "utf8"));
const at = (busy: number, set = all.even) => set.rows.find((r: { busy: number }) => r.busy === busy);

test("the figure shows the recorded run", () => {
  assert.deepEqual(data.rows, all.even.rows);
  assert.equal(data.requests, all.requests);
});

test("a wire faster than all its senders together hides every layer but the last", () => {
  for (const name of ["even", "grouped", "poisson", "even_2_servers", "even_half_busy"]) {
    for (const r of all[name].rows) {
      // The wire keeps up with all of them: next to nothing. It is well behind: a queue.
      if (r.speed >= all[name].servers) assert.ok(r.layer < 0.06 * r.whole, `${name} ${r.busy}`);
      if (r.speed < 0.9 * all[name].servers) assert.ok(r.layer > 0.05 * all[name].mean_prefill, `${name} ${r.busy}`);
      // Sending by layer always helps the mean.
      assert.ok(r.whole > r.layer);
    }
  }
});

test("the numbers in the text", () => {
  assert.equal(at(0.95).speed, 5.89);
  assert.ok(Math.abs(at(0.95).whole - 6.4) < 0.05 && Math.abs(at(0.95).layer - 5.0) < 0.05);
  assert.ok(Math.abs(at(0.76).whole - 1.2) < 0.05);
  assert.ok(Math.abs(at(0.5).whole - 0.35) < 0.01 && at(0.5).layer <= 0.012);
  assert.ok(Math.abs(at(0.95).layer_alone - 0.009) < 0.001);
  assert.ok(Math.abs(all.even.mean_prefill - 1.65) < 0.01);
  const [three, , , , last] = all.fifth_fewer;
  assert.deepEqual([three.busy, three.whole, three.by_layer, three.fewer_bytes].map((v) => v.toFixed(2)), ["0.75", "1.14", "0.18", "0.54"]);
  assert.deepEqual([last.busy, last.whole, last.by_layer, last.fewer_bytes].map((v) => v.toFixed(2)), ["0.95", "6.41", "5.03", "1.20"]);
  const random = all.poisson_95_seeds.map((r: number[]) => r[0] / at(0.95).whole);
  assert.equal(Math.round(Math.min(...random)), 2);
  assert.equal(Math.round(Math.max(...random)), 6);
  assert.deepEqual(all.shorter_than["4000"], [0.335, 0.048]);
});

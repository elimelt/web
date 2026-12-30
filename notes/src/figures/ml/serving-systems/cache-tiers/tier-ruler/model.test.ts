import assert from "node:assert/strict";
import { test } from "node:test";
import { GROUPS, QWEN3_8B, ROWS, TIERS, loadWins, place, wins } from "./model.ts";
import { render, say } from "./render.ts";

const tier = (id: string) => TIERS.find((t) => t.id === id)!;
const rates = (model: string): number[] => ROWS.find((r) => r.model === model)!.points.map((p) => p.rate);

test("rates follow from the published times and sizes", () => {
  // Mooncake prints 4.50 GB (GiB) for 32,768 tokens.
  assert.equal((32768 * QWEN3_8B) / 2 ** 30, 4.5);
  const r = rates("Qwen3-8B").at(-1)!;
  assert.ok(Math.abs(r - (4.5 * 2 ** 30) / (0.74962 - 0.03165) / 1e9) < 1e-9);
  assert.equal(r.toFixed(1), "6.7");
  assert.equal((rates("MiniMax-M2.5")[2] * 8).toFixed(2), "59.93");
});

test("the scale holds every point", () => {
  for (const x of [...ROWS.flatMap((r) => r.points), ...TIERS]) assert.ok(place(x.rate) > 0 && place(x.rate) < 1);
});

test("what the text says of the tiers", () => {
  assert.equal(say(tier("ssd4")), "SSD, PCIe 4, 6 GB/s: faster than the GPUs on 25 of 27 prompts");
  assert.match(render(), /aria-pressed="true" disabled>SSD, PCIe 4</);
  const [hybrid, every] = GROUPS.map((g) => g.rows.flatMap((r) => r.points));
  assert.equal(hybrid.length, 16);
  assert.ok(hybrid.every((p) => loadWins(tier("net10").rate, p.rate)));
  assert.equal(every.filter((p) => loadWins(tier("net10").rate, p.rate)).length, 2); // both at 1K tokens
  assert.deepEqual(ROWS.filter((r) => r.points.some((p) => p.rate > 6)).map((r) => r.model), ["MiniMax-M2.5", "Qwen3-8B"]);
  for (const id of ["net100", "ssd5", "host5"]) assert.deepEqual(wins(tier(id).rate), [27, 27]);
});

test("what the text says of the length: six of seven rise to 32K, four fall after it", () => {
  assert.deepEqual(ROWS.filter((r) => r.points[2].rate < r.points[0].rate).map((r) => r.model), ["Ring-2.5-1T"]);
  assert.deepEqual(ROWS.filter((r) => r.points[3]?.rate < r.points[2].rate).map((r) => r.model), ["Qwen3.5-397B", "Ring-2.5-1T", "MiniMax-M2.5", "Qwen3-235B"]);
  // The decision at the end: both at once with one PCIe 4 SSD.
  assert.equal((1 / (1 + 6 / rates("Qwen3-8B")[2])).toFixed(2), "0.53");
  assert.equal(Math.round(6 / rates("Ring-2.5-1T")[2]), 19);
});

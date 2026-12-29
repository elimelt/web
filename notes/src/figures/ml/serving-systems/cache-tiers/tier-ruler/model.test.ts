import assert from "node:assert/strict";
import { test } from "node:test";
import { QWEN3_8B, ROWS, TIERS, place, rateAt, wins } from "./model.ts";
import { render, say } from "./render.ts";

test("rates follow from the published times and sizes", () => {
  // Mooncake prints 4.50 GB (GiB) for 32,768 tokens.
  assert.equal((32768 * QWEN3_8B) / 2 ** 30, 4.5);
  const r = ROWS.find((x) => x.model === "Qwen3-8B")!.points.at(-1)!.rate;
  assert.ok(Math.abs(r - (4.5 * 2 ** 30) / (0.74962 - 0.03165) / 1e9) < 1e-9);
  assert.equal(r.toFixed(1), "6.7");
  assert.equal((ROWS.find((x) => x.model === "MiniMax-M2.5")!.points[2].rate * 8).toFixed(2), "59.93");
});

test("the scale holds every point and inverts", () => {
  for (const x of [...ROWS.flatMap((r) => r.points), ...TIERS]) {
    assert.ok(place(x.rate) > 0 && place(x.rate) < 1);
    assert.ok(Math.abs(rateAt(place(x.rate)) / x.rate - 1) < 1e-9);
  }
});

test("what the text says of three tiers", () => {
  assert.match(say(6), /^SSD, PCIe 4, 6 GB\/s/);
  const hybrids = ROWS.filter((r) => r.model.includes("hybrid")).flatMap((r) => r.points);
  assert.ok(hybrids.every((p) => p.rate < 1.25));
  assert.equal(hybrids.length, 16);
  const [n, all] = wins(55);
  assert.equal(n, all);
  assert.match(render(), /aria-pressed="true" disabled>SSD, PCIe 4</);
  console.log(TIERS.map((t) => say(t.rate)).join("\n"));
});

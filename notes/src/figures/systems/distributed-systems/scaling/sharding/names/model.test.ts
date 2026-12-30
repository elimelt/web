import assert from "node:assert/strict";
import { test } from "node:test";
import check from "../../../../../../../content/systems/distributed-systems/scaling/sharding-experiments/figure-check.json" with { type: "json" };
import { OLD, ROWS, join, murmur3, pieces } from "./model.ts";

test("the hash agrees with Python's mmh3", () => {
  for (const [text, [plain, seeded]] of Object.entries(check.murmur)) {
    assert.equal(murmur3(text), plain);
    assert.equal(murmur3(text, 7), seeded);
  }
});

/** The first point at or after a hash, found by looking at every point. */
function slow(names: string[], points: number, hash: number): string {
  let best = { gap: Infinity, owner: "" };
  for (const owner of names) {
    for (let i = 0; i < points; i++) {
      const gap = (murmur3(`${owner}#${i}`) - hash + 2 ** 32) % 2 ** 32;
      if (gap < best.gap) best = { gap, owner };
    }
  }
  return best.owner;
}

test("pieces and the takeover agree with looking keys up one by one", () => {
  for (const points of [1, 8]) {
    const all = pieces(OLD, points);
    assert.ok(Math.abs(all.reduce((s, p) => s + p.size, 0) - 1) < 1e-9);
    const j = join(OLD, "cache-9", points);
    for (let i = 0; i < 1500; i++) {
      const hash = murmur3(`key ${i}`);
      const x = hash / 2 ** 32;
      const before = slow(OLD, points, hash);
      const after = slow([...OLD, "cache-9"], points, hash);
      assert.equal(all.find((p) => x >= p.at && x < p.at + p.size)!.owner, before);
      const t = j.taken.find((p) => x >= p.at && x < p.at + p.size);
      assert.equal(after, t ? "cache-9" : before);
      if (t) assert.equal(t.from, before);
    }
  }
});

test("the numbers in the text", () => {
  const says = (name: string) => ROWS.map((v) => (join(OLD, name, v).share * 9).toFixed(2));
  assert.deepEqual(says("cache-9"), ["0.92", "1.16", "0.95"]);
  assert.equal(says("helsinki")[0], "2.98");
  assert.equal(says("cache-i")[0], "0.02");
  assert.equal(join(OLD, "helsinki", 1).donors, 1);
});

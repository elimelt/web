import assert from "node:assert/strict";
import { test } from "node:test";
import { C, C2, EDGES, bars } from "./model.ts";

const orders = (left: string[]): string[][] => (left.length ? left.flatMap((v) => orders(left.filter((w) => w !== v)).map((o) => [v, ...o])) : [[]]);

test("whatever the start, the last to close is in C, and nothing of C′ closes after it", () => {
  for (const starts of orders([...C, ...C2])) {
    const order = bars(starts).map((b) => b.name);
    assert.equal(order.length, 4);
    assert.ok(C.includes(order[3]), order.join());
  }
});

test("the two drawings: C′ inside a, then C′ to the left of all of C", () => {
  const at = (starts: string[]) => Object.fromEntries(bars(starts).map((b) => [b.name, [b.open, b.close]]));
  assert.deepEqual(at(["a", "b", "c", "d"]), { a: [0, 8], b: [1, 3], c: [3, 7], d: [4, 6] });
  assert.deepEqual(at(["c", "a", "b", "d"]), { c: [0, 4], d: [1, 3], a: [4, 8], b: [5, 7] });
});

test("the first to close can still leave its component", () => {
  assert.equal(bars(["a"])[0].name, "b");
  assert.ok(EDGES.b.includes("a") && EDGES.a.includes("c"));
});

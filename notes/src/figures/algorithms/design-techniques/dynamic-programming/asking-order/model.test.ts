import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FEWEST, MOST, REQUESTS, clash, leftovers, sorted, type Request } from "./model.ts";

// Written by dp-harness/leftovers.py, which finds the sets in another way.
const ref = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/design-techniques/dp-harness/leftovers.json", import.meta.url), "utf8"));

// Every yes/no history played out one by one, with sets of names.
function play(open: Request[], seen: Map<string, number>): void {
  const key = open.map((q) => q.id).join();
  seen.set(key, (seen.get(key) ?? 0) + 1);
  if (!open.length) return;
  const [first, ...rest] = open;
  play(rest, seen);
  play(rest.filter((q) => !clash(q, first)), seen);
}

const shuffle = (seed: number): Request[] => {
  let x = seed;
  const key = new Map(REQUESTS.map((q) => [q.id, (x = (x * 48271) % 2147483647)]));
  return [...REQUESTS].sort((a, b) => key.get(a.id)! - key.get(b.id)!);
};

test("the page's people are the script's", () => {
  assert.deepEqual(REQUESTS.map((q) => [q.start, q.end, q.price]), ref.nine);
  assert.equal(ref.best, 26);
});

test("named orders leave as many as the script counts", () => {
  const names = { written: "as written", price: "highest price first", longest: "longest first", last: "last to leave first" };
  for (const [ours, theirs] of Object.entries(names)) assert.equal(leftovers(sorted(ours)).length, ref.orders[theirs], ours);
});

test("the sets and the number of ways match histories played out one by one", () => {
  for (let s = 1; s <= 200; s++) {
    const order = shuffle(s * 7919);
    const seen = new Map<string, number>();
    play(order, seen);
    const ours = leftovers(order).map((l) => [order.filter((_, i) => l.open & (1 << i)).map((q) => q.id).join(), l.ways]);
    assert.deepEqual(new Map(ours as [string, number][]), seen);
    assert.ok(ours.length >= FEWEST && ours.length <= MOST);
  }
});

test("fewest and most are those over all orders", () => {
  const counts = Object.keys(ref.all_orders.counts).map(Number);
  assert.equal(Math.min(...counts), FEWEST);
  assert.equal(Math.max(...counts), MOST);
});

import assert from "node:assert/strict";
import test from "node:test";
import { ORDERS } from "../Orders/model.ts";
import { START, canSwap, swap } from "./model.ts";
import { OPENING, endHtml, wrongOrder } from "./render.ts";

test("swaps reach exactly the twenty orders", () => {
  const seen = new Set([START]);
  for (const o of seen) for (let i = 0; i < 5; i++) if (canSwap(o, i)) seen.add(swap(o, i));
  assert.deepEqual([...seen].sort(), ORDERS);
});

test("one swap from the start is enough, and only the two orders without overlap are safe", () => {
  assert.equal(wrongOrder(START), false);
  assert.equal(wrongOrder(swap(START, 2)), true);
  assert.deepEqual(ORDERS.filter((o) => !wrongOrder(o)), ["AAABBB", "BBBAAA"]);
  assert.match(endHtml(START), /Bob is still on call/);
  assert.match(endHtml(OPENING), /Nobody is on call/);
});

test("a swap undoes itself and leaves one transaction's own steps alone", () => {
  assert.equal(swap(swap(START, 2), 2), START);
  assert.equal(swap(START, 0), START);
});

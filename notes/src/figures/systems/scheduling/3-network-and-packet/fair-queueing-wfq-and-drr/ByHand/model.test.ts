import assert from "node:assert/strict";
import { test } from "node:test";
import { legal, send, settle, TURNS } from "./model.ts";
import { sayHtml } from "./render.ts";

test("one packet in turn makes five late, C3 the most", () => {
  assert.match(sayHtml(send(TURNS)), /^5 of 10 packets are late, C3 by 3\.9 ms\.$/);
});

test("the last queue empties by itself, and nonsense is dropped", () => {
  assert.equal(settle(legal("CCCCBBB")), "CCCCBBBAAA");
  assert.equal(legal("xCCCCC9b"), "CCCCB");
  assert.deepEqual(send("").late, []);
});

test("a packet is said to be late in advance exactly when no way to go on saves it", () => {
  assert.deepEqual(send("A").doomed.map((p) => p.flow + p.k), ["C1", "C2"]);
  assert.match(sayHtml(send("CCCBCABABA")), /4,200/);
});

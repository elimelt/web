import assert from "node:assert/strict";
import test from "node:test";
import { HOSTS, always, atNine, still } from "./hosts.ts";

test("always on: nobody for half a lease, then evenly until the lease is up", () => {
  assert.equal(always.length, HOSTS);
  assert.deepEqual([0, 6, 12, 15, 18, 21, 24].map((h) => still(always, h)), [12, 12, 12, 9, 6, 3, 0]);
});

test("switched on at nine: everybody at nine the next morning", () => {
  assert.deepEqual([0, 12, 14.9, 15, 18, 24].map((h) => still(atNine, h)), [12, 12, 12, 0, 0, 0]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { HOSTS, left, still } from "./hosts.ts";

test("nobody for half a lease, then evenly until the lease is up", () => {
  assert.equal(left.length, HOSTS);
  assert.deepEqual([0, 6, 12, 15, 18, 21, 24].map(still), [24, 24, 24, 18, 12, 6, 0]);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { FIELDS, read, sum } from "./model.ts";
import recorded from "./recorded.json" with { type: "json" };

test("thirteen fields fill twenty bytes, and a router changes two of them", () => {
  assert.equal(FIELDS.length, 13);
  assert.equal(FIELDS.reduce((s, f) => s + f[1], 0), 160);
  const [before, r1, r2] = [recorded.before, recorded.after, recorded["at h2"]].map(read);
  const changed = (a: typeof before, b: typeof before) => a.filter((f, i) => f.value !== b[i].value).map((f) => f.name);
  assert.deepEqual(changed(before, r1), ["TTL", "Header checksum"]);
  assert.deepEqual(changed(r1, r2), ["TTL", "Header checksum"]);
  for (const h of [recorded.before, recorded.after, recorded["at h2"]]) assert.equal(sum(h), 0xffff);
  // One off the TTL takes 0x0100 from its word, so the checksum gains 0x0100.
  const check = (h: string) => parseInt(h.slice(20, 24), 16);
  assert.equal(check(recorded.after) - check(recorded.before), 0x0100);
});

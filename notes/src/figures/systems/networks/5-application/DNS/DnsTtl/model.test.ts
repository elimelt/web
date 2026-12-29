import assert from "node:assert/strict";
import { test } from "node:test";
import { TTLS, perQuery } from "./model.ts";

test("lookups per query match a replay of random arrivals", () => {
  let x = 1;
  const rand = () => (x = (x * 48271) % 2147483647) / 2147483647;
  for (const [ttl] of TTLS.slice(0, 2)) {
    let now = 0, until = -1, sent = 0;
    const n = 3_000_000;
    for (let i = 0; i < n; i++) {
      now += -Math.log(rand()) / 10;
      if (now >= until) sent++, (until = now + ttl);
    }
    assert.ok(Math.abs(n / sent / perQuery(ttl) - 1) < 0.01, `${n / sent} for ${ttl}`);
  }
});

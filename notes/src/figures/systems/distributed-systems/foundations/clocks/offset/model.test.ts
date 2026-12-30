import assert from "node:assert/strict";
import { test } from "node:test";
import { STAMPS, estimate, legs, possible } from "./model.ts";

test("the page's exchange", () => {
  assert.deepEqual(estimate(), { offset: 10, delay: 10 });
  assert.deepEqual(possible(), [5, 15]);
  assert.deepEqual(legs(12), { request: 3, reply: 7 });
});

test("stamps made from any true offset and legs give a range that holds it, touching the ends when a leg takes no time", () => {
  for (let ahead = -20; ahead <= 20; ahead += 4) for (let out = 0; out <= 12; out += 3) for (let back = 0; back <= 12; back += 3) for (const work of [0, 2]) {
    const stamps = [7, 7 + out + ahead, 7 + out + work + ahead, 7 + out + work + back];
    assert.deepEqual(legs(ahead, stamps), { request: out, reply: back });
    const [low, high] = possible(stamps);
    assert.ok(low <= ahead && ahead <= high);
    assert.equal(high === ahead, out === 0);
    assert.equal(low === ahead, back === 0);
    assert.equal(estimate(stamps).delay, out + back);
  }
  assert.equal(STAMPS.length, 4);
});

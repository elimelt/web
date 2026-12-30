import assert from "node:assert/strict";
import { test } from "node:test";
import { WAVE, render, rms } from "./render.ts";

test("RMS agrees with squaring, averaging and taking the root", () => {
  for (const [o, a] of [[WAVE.offset, WAVE.amplitude], [0, 170], [3, 0.5]]) {
    let sum = 0;
    for (let k = 0; k < 1000; k++) sum += (o + a * Math.sin((2 * Math.PI * k) / 1000)) ** 2;
    assert.ok(Math.abs(Math.sqrt(sum / 1000) - rms(o, a)) < 1e-9);
  }
  assert.ok(Math.abs(rms(1, 2) - Math.sqrt(3)) < 1e-12);
  assert.doesNotMatch(render(), /NaN|undefined/);
});

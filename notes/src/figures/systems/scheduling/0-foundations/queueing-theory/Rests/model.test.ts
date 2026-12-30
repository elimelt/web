import assert from "node:assert/strict";
import { test } from "node:test";
import { STATES, WORK, resize, rest, wait } from "./model.ts";

const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test("the numbers the text gives", () => {
  close(rest(STATES.equal), 0.5);
  close(wait(STATES.equal), 1);
  close(rest(STATES.mixed), 1.02);
  close(wait(STATES.mixed), 2.04);
});

test("resizing keeps the work and never makes a job vanish", () => {
  let sizes = STATES.mixed;
  let seed = 3;
  for (let k = 0; k < 2000; k++) {
    seed = (seed * 48271) % 2147483647;
    sizes = resize(sizes, seed % 5, (seed % 1200) / 100 - 1);
    close(sizes.reduce((a, b) => a + b, 0), WORK, 1e-6);
    assert.ok(sizes.every((s) => s >= 0.1 - 1e-9));
    assert.ok(rest(sizes) >= rest(STATES.equal) - 1e-9, "equal jobs leave the least");
  }
});

test("the wait is the one a simulated queue with random arrivals has", () => {
  let seed = 11;
  const r = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (const sizes of Object.values(STATES)) {
    let w = 0, sum = 0;
    const n = 1_500_000;
    for (let k = 0; k < n; k++) {
      sum += w;
      // Five jobs in 20 s on average: gaps of 4 s.
      w = Math.max(0, w + sizes[Math.floor(r() * 5)] + 4 * Math.log(1 - r()));
    }
    close(sum / n, wait(sizes), 0.03);
  }
});

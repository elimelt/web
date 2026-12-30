import assert from "node:assert/strict";
import { test } from "node:test";
import { PERIOD, SIZE, STATES, serve } from "./model.ts";

const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test("evenly spaced jobs never wait, and ten at once wait 2.25 s", () => {
  close(serve(STATES.even).wait, 0);
  close(serve(STATES.together).wait, 2.25);
  close(serve(STATES.even).clock, 0.125);
  close(serve(STATES.together).clock, 1.25);
});

/** The same system by small time steps: work drains at rate one and jumps at each arrival. */
function stepped(times: number[]) {
  const dt = 1e-3;
  const n = PERIOD / dt;
  let work = 0, found = 0, area = 0;
  for (let k = 0; k < 3 * n; k++) {
    const last = k >= 2 * n;
    for (const t of times) {
      if (Math.round(t / dt) !== k % n) continue;
      if (last) found += work;
      work += SIZE;
    }
    if (last) area += work * dt;
    work = Math.max(0, work - dt);
  }
  return { wait: found / times.length, clock: area / PERIOD };
}

test("waits and the clock's average agree with a stepped simulation", () => {
  let seed = 7;
  const r = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const sets = [STATES.random, ...Array.from({ length: 30 }, (_, k) => Array.from({ length: 10 }, () => Math.round(r() * (k % 3 ? 200 : 40)) / 20 % PERIOD))];
  for (const times of sets) {
    const a = serve(times), b = stepped(times);
    close(a.wait, b.wait, 2e-3);
    close(a.clock, b.clock, 2e-3);
  }
});

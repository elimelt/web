import assert from "node:assert/strict";
import test from "node:test";
import { K, NUMBERS, shortest, sums, verdicts } from "./model.ts";

/** Small seeded generator, so a failure can be repeated. */
function random(seed: number) {
  return (lo: number, hi: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return lo + ((seed >>> 8) % (hi - lo + 1));
  };
}

/** The deque of the note's shortest_at_least, after the last number. */
function deque(numbers: number[], k: number): number[] {
  const P = sums(numbers);
  const starts: number[] = [];
  P.forEach((p, r) => {
    while (starts.length && p - P[starts[0]] >= k) starts.shift();
    while (starts.length && P[starts.at(-1)!] >= p) starts.pop();
    starts.push(r);
  });
  return starts;
}

test("a needed start is the only one that gives the answer after its next number", () => {
  const pick = random(7);
  for (let t = 0; t < 3000; t++) {
    const numbers = Array.from({ length: pick(1, 7) }, () => pick(-5, 6));
    const k = pick(1, 9);
    verdicts(numbers, k).forEach((v, i) => {
      if (v.kind !== "needed") return;
      const then = [...numbers, v.next];
      assert.equal(shortest(then, k), v.length);
      assert.ok(shortest(then, k, i) > v.length);
      assert.ok(deque(numbers, k).includes(i));
    });
  }
});

test("without a used or beaten start no future changes the answer", () => {
  const pick = random(11);
  for (let t = 0; t < 3000; t++) {
    const numbers = Array.from({ length: pick(1, 7) }, () => pick(-5, 6));
    const k = pick(1, 9);
    const found = shortest(numbers, k);
    const then = [...numbers, ...Array.from({ length: pick(1, 5) }, () => pick(-6, 12))];
    verdicts(numbers, k).forEach((v, i) => {
      if (v.kind !== "needed") assert.equal(Math.min(found, shortest(then, k)), Math.min(found, shortest(then, k, i)));
    });
  }
});

test("the drawn numbers show both reasons, and the deque keeps the rest", () => {
  const v = verdicts(NUMBERS, K);
  assert.deepEqual(sums(NUMBERS), [0, 3, 1, 4, 2, 7]);
  assert.deepEqual(v.map((x) => x.kind), ["used", "beaten", "needed", "beaten", "needed", "needed"]);
  assert.deepEqual(deque(NUMBERS, K), [2, 4, 5]);
});

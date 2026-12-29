import assert from "node:assert/strict";
import { test } from "node:test";
import { GPUS, LLAMA, MOST, SEQUENCES, START, allowed, divide, type Factors } from "./division.ts";

const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);
const every: Factors[] = [];
for (let t = 1; t <= MOST.t; t *= 2) for (let c = 1; c <= MOST.c; c *= 2) for (let p = 1; p <= MOST.p; p *= 2) if (allowed({ t, c, p })) every.push({ t, c, p });

test("the product stays 16,384 and the shares add up, at every setting", () => {
  assert.ok(every.length > 200);
  for (const f of every) {
    const d = divide(f);
    assert.equal(d.t * d.c * d.p * d.copies, GPUS);
    assert.equal(d.team * d.teams, GPUS);
    near(d.computing + d.messages + d.waiting, 1, 1e-12);
    for (const x of [d.computing, d.messages, d.waiting]) assert.ok(x >= 0 && x <= 1, JSON.stringify(f));
    near(d.state + d.activations, d.memory, 1e-9);
  }
});

test("no more teams can compute than there are sequences", () => {
  // Counted without the planner: a team needs a sequence of its own.
  for (const f of every) {
    const d = divide(f);
    const teams = GPUS / (f.t * f.c);
    assert.ok(d.computing <= Math.min(1, SEQUENCES / teams) + 1e-9, JSON.stringify(f));
  }
});

test("what the text says about the figure's states", () => {
  const pct = (f: Factors) => Math.round(100 * divide(f).ofPeak);
  const gb = (f: Factors) => Math.round(divide(f).memory);
  assert.deepEqual([pct(START), gb(START), divide(START).teams], [3, 67, 2048]);
  assert.deepEqual([pct(LLAMA), gb(LLAMA), divide(LLAMA).teams], [40, 73, 128]);
  assert.deepEqual([4, 8, 32].map((p) => gb({ ...LLAMA, p })), [132, 94, 65]);
  assert.deepEqual([4, 8, 32].map((p) => pct({ ...LLAMA, p })), [42, 41, 38]);
  assert.equal(pct({ t: 16, c: 8, p: 16 }), 38);
  assert.deepEqual([pct({ t: 8, c: 32, p: 16 }), pct({ t: 4, c: 32, p: 16 }), gb({ t: 4, c: 32, p: 16 })], [42, 42, 101]);
  assert.deepEqual([pct({ ...LLAMA, p: 1 }), gb({ ...LLAMA, p: 1 })], [50, 69]);
  assert.equal(gb({ t: 1, c: 128, p: 16 }), 267);
  assert.deepEqual([4, 8, 32].map((p) => divide({ ...LLAMA, p }).fits), [false, false, true]);
});

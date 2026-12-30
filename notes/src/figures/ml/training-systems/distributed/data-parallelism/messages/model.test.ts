import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DELAY, MiB, N, NAMED, PIECES, SPEED, START, TOKENS, least, parse, pytorch, run, toggle, type Cut } from "./model.ts";

const folder = "content/ml/training-systems/distributed/data-parallelism/";
const timing = JSON.parse(readFileSync(folder + "results-timing.json", "utf8"));

/** The same queue as a clock that moves in small steps. */
function byClock(cut: Cut, tokens: number, delay: number, dt = 0.002): number {
  const ready = PIECES.map((p) => (p.ready * tokens) / TOKENS);
  let t = 0;
  let k = 0;
  let left = -1;
  while (k < cut.length) {
    if (left < 0 && t >= ready[cut[k] - 1]) {
      const from = k ? cut[k - 1] : 0;
      left = delay * DELAY + PIECES.slice(from, cut[k]).reduce((s, p) => s + p.bytes, 0) / SPEED;
    }
    if (left >= 0) {
      left -= dt;
      if (left <= 0) {
        k++;
        left = -1;
      }
    }
    t += dt;
  }
  return t - ready[N - 1];
}

test("agrees with a clock that moves in small steps", () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 40; i++) {
    const cut = [...PIECES.keys()].map((j) => j + 1).filter((j) => j === N || rnd() < 0.3);
    const tokens = 32 + Math.floor(rnd() * 160);
    const delay = i % 2 ? 1 : 10;
    assert.ok(Math.abs(run({ cut, tokens, delay }).wait - byClock(cut, tokens, delay)) < 0.1);
  }
});

test("least is the best of all cuts into four messages", () => {
  for (const [tokens, delay] of [[128, 1], [64, 10]]) {
    let best = Infinity;
    for (let a = 1; a < N - 2; a++) for (let b = a + 1; b < N - 1; b++) for (let c = b + 1; c < N; c++) best = Math.min(best, run({ cut: [a, b, c, N], tokens, delay }).wait);
    assert.ok(Math.abs(least(tokens, delay)[4] - best) < 1e-9);
  }
});

test("PyTorch's rule gives the message sizes that DDP was seen to use", () => {
  const mib = (cut: Cut) => run({ ...START, cut }).messages.map((m) => m.bytes / MiB);
  const same = (cut: Cut, key: string) => mib(cut).forEach((v, i) => assert.ok(Math.abs(v - timing.configs[key].bucket_MiB[i]) < 0.02));
  same(pytorch(), "default");
  same(pytorch(5, 5), "5");
  same(pytorch(25, 25), "25");
  same(NAMED.all, "100");
});

test("the text's numbers", () => {
  const wait = (s: string) => run(parse(s)).wait;
  const is = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 0.051, `${a} is not ${b}`);
  is(wait("pytorch"), 17.5);
  is(wait("shrinking"), 7.4);
  is(least(TOKENS, 1)[5], 7.4);
  is(wait("each"), 5.0);
  is(Math.min(...least(TOKENS, 1)), 5.0);
  is(wait("all"), 101.4);
  is(wait("each delay=10"), 157.1);
  is(wait("pytorch delay=10"), 32.6);
  is(wait("pytorch tokens=64"), 45.8);
  is(Math.min(...least(64, 1)), 31.6);
  is(PIECES[N - 1].ready, 154.4);
  // All bytes take 100.6 ms, which is the backward pass of 83 tokens.
  const all = PIECES.reduce((s, p) => s + p.bytes, 0) / SPEED;
  is(all, 100.6);
  assert.equal(Math.round((all / PIECES[N - 1].ready) * TOKENS), 83);
  assert.deepEqual(run(parse("shrinking")).messages.map((m) => Math.round(m.bytes / MiB)), [37, 28, 16, 12, 4]);
});

test("a piece is cut and joined again, and the last one always sends", () => {
  assert.deepEqual(toggle(toggle([N], 3), 9), [3, 9, N]);
  assert.deepEqual(toggle([3, N], 3), [N]);
  assert.deepEqual(toggle([3, N], N), [3, N]);
});

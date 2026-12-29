import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BATCHES, EACH, GPUS, TOKENS, balance, inOrder, loads, score, trade, type Batch } from "./model.ts";

const notes = "../../../../../../content/ml/serving-systems/";
const read = (path: string) => JSON.parse(readFileSync(new URL(notes + path, import.meta.url), "utf8"));
const numbers = read("mixture-of-experts-experiments/numbers.json");
const ids = BATCHES.map((b) => b.id);

test("the tokens are the recorded routes", () => {
  const { domains } = read("mixture-of-experts/router-e64-layer11.json");
  const from: Record<Batch, [string, number]> = { posts: ["prose", 0], more: ["prose", 4096], code: ["code", 4096], shakespeare: ["shakespeare", 4096], math: ["math", 4096] };
  for (const id of ids) {
    const [text, start] = from[id];
    const n = Array<number>(64).fill(0);
    for (const e of Buffer.from(domains[text], "base64").subarray(start, start + 4096)) n[e]++;
    assert.deepEqual(TOKENS[id], n, id);
  }
});

test("scores are those of the Python version, which matches DeepSeek's own code", () => {
  const block = numbers["block 12, 8 per GPU"];
  const python = { more: "prose", code: "code", shakespeare: "shakespeare", math: "math" } as const;
  const same = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 6e-4, `${what}: ${a}, Python has ${b}`);
  for (const [id, name] of Object.entries(python)) {
    same(score(balance("posts"), id as Batch).ratio, block["fitted to blog posts"][name], `balanced, ${id}`);
    same(score(inOrder("posts"), id as Batch).ratio, block["original order"][name], `in order, ${id}`);
  }
  same(score(inOrder("posts"), "posts").ratio, block["original order, first half of blog posts"], "in order, posts");
  same(score(balance("posts"), "posts").ratio, block["fitted to blog posts, on the same tokens"], "balanced, posts");
});

// All 90 ways to seat 6 experts on 3 GPUs, two to each, against the same greedy rule.
test("on small cases the rule is never better than the best of all, and close to it", () => {
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647) % 100;
  let worst = 1;
  for (let round = 0; round < 500; round++) {
    const w = Array.from({ length: 6 }, next);
    let best = Infinity;
    for (let k = 0; k < 3 ** 6; k++) {
      const at = w.map((_, i) => Math.floor(k / 3 ** i) % 3);
      if ([0, 1, 2].some((g) => at.filter((x) => x === g).length !== 2)) continue;
      best = Math.min(best, Math.max(...[0, 1, 2].map((g) => w.reduce((t, x, i) => t + (at[i] === g ? x : 0), 0))));
    }
    const total = [0, 0, 0];
    const held = [0, 0, 0];
    for (const x of [...w].sort((a, b) => b - a)) {
      const g = [0, 1, 2].filter((g) => held[g] < 2).sort((a, b) => total[a] - total[b])[0];
      total[g] += x;
      held[g]++;
    }
    assert.ok(Math.max(...total) >= best);
    worst = Math.max(worst, Math.max(...total) / best);
  }
  assert.ok(worst <= 4 / 3 + 1e-9, `${worst}`);
});

test("a trade moves two experts and nothing else", () => {
  let seats = inOrder("posts");
  for (let k = 0; k < 400; k++) {
    const [a, b] = [(k * 37) % 64, (k * 11 + 5) % 64];
    const after = trade(seats, a, b, "math");
    assert.deepEqual(after.flat().sort((x, y) => x - y), Array.from({ length: 64 }, (_, i) => i));
    assert.ok(after.length === GPUS && after.every((s) => s.length === EACH));
    assert.equal(loads(after, "math").reduce((x, y) => x + y), 4096);
    const moved = after.flatMap((s, g) => s.filter((e) => !seats[g].includes(e)));
    assert.ok(moved.length === 0 || (moved.length === 2 && moved.includes(a) && moved.includes(b)));
    seats = after;
  }
});

test("the text's numbers", () => {
  const start = inOrder("posts");
  let one = Infinity;
  for (let a = 0; a < 64; a++) for (let b = 0; b < a; b++) one = Math.min(one, score(trade(start, a, b, "posts"), "posts").ratio);
  assert.equal(one.toFixed(2), "1.25");
  assert.equal(score(start, "posts").ratio.toFixed(2), "1.86");
  const shown = Object.fromEntries(ids.map((id) => [id, score(balance("posts"), id).ratio.toFixed(2)]));
  assert.deepEqual(shown, { posts: "1.00", more: "1.04", code: "1.81", shakespeare: "1.84", math: "1.76" });
  assert.deepEqual([TOKENS.posts[60], TOKENS.shakespeare[60]], [23, 380]);
  assert.equal(Math.max(...TOKENS.posts), 322); // 5.0 times 64, and 63% of 512
});

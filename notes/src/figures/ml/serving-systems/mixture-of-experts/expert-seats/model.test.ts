import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BATCHES, EACH, GPUS, READ, TOKEN, TOKENS, balance, inOrder, loads, score, share, time, trade, type Batch, type Size } from "./model.ts";

const notes = "../../../../../../content/ml/serving-systems/";
const read = (path: string) => JSON.parse(readFileSync(new URL(notes + path, import.meta.url), "utf8"));
const numbers = read("mixture-of-experts-experiments/numbers.json");
const ids = BATCHES.map((b) => b.id);

test("the tokens are the recorded picks", () => {
  const picks = read("mixture-of-experts-experiments/picks.json");
  const from: Record<Batch, [string, number]> = { posts: ["prose", 0], more: ["prose", 1], code: ["code", 1], shakespeare: ["shakespeare", 1], math: ["math", 1] };
  for (const id of ids) {
    const [text, half] = from[id];
    const all = Buffer.from(picks.gapped[text]["12"], "base64");
    const cut = picks["first half"].gapped[text];
    const n = Array<number>(64).fill(0);
    for (const e of half ? all.subarray(cut) : all.subarray(0, cut)) n[e]++;
    assert.deepEqual(TOKENS[id], n, id);
  }
});

test("scores are those of the Python version, whose balancer matches DeepSeek's own code", () => {
  const block = numbers["gapped, block 12, 8 per GPU"];
  const python = { more: "prose", code: "code", shakespeare: "shakespeare", math: "math" } as const;
  const same = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 6e-4, `${what}: ${a}, Python has ${b}`);
  for (const [size, name] of [["prompts", "prompts"], ["answers", "one step"]] as [Size, string][]) {
    const o = block[name];
    for (const [id, text] of Object.entries(python)) {
      same(score(balance("posts"), id as Batch, size).ratio, o["balanced for blog posts"][text], `balanced, ${id}`);
      same(score(inOrder("posts"), id as Batch, size).ratio, o["in order"][text], `in order, ${id}`);
    }
    same(score(inOrder("posts"), "posts", size).ratio, o["in order, first half of blog posts"], "in order, posts");
    same(score(balance("posts"), "posts", size).ratio, o["balanced for blog posts, same tokens"], "balanced, posts");
  }
});

test("an expert takes as long as its reading or its arithmetic, whichever is longer", () => {
  assert.equal(READ.toFixed(1), "13.1");
  assert.equal(TOKEN.toFixed(3), "0.045");
  for (const id of ids)
    for (let e = 0; e < 64; e++) {
      const n = share(e, id) * 131072;
      if (n > 296) assert.ok(Math.abs(time(e, id, "prompts") - n * TOKEN) < 1e-9);
      else if (n > 0) assert.equal(time(e, id, "prompts"), READ);
      assert.ok(time(e, id, "answers") === READ || TOKENS[id][e] === 0 || share(e, id) * 2048 > 295);
    }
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
    const sum = (x: number[]) => x.reduce((t, y) => t + y);
    assert.ok(Math.abs(sum(loads(after, "math", "prompts")) - sum(loads(seats, "math", "prompts"))) < 1e-6);
    const moved = after.flatMap((s, g) => s.filter((e) => !seats[g].includes(e)));
    assert.ok(moved.length === 0 || (moved.length === 2 && moved.includes(a) && moved.includes(b)));
    seats = after;
  }
});

test("the text's numbers", () => {
  const start = inOrder("posts");
  let one = Infinity;
  for (let a = 0; a < 64; a++) for (let b = 0; b < a; b++) one = Math.min(one, score(trade(start, a, b, "posts"), "posts", "prompts").ratio);
  assert.equal(one.toFixed(2), "1.09");
  assert.equal(score(start, "posts", "prompts").ratio.toFixed(2), "1.30");
  const shown = (size: Size) => Object.fromEntries(ids.map((id) => [id, score(balance("posts"), id, size).ratio.toFixed(2)]));
  assert.deepEqual(shown("prompts"), { posts: "1.01", more: "1.10", code: "1.67", shakespeare: "1.55", math: "1.50" });
  assert.deepEqual(shown("answers"), { posts: "1.00", more: "1.00", code: "1.03", shakespeare: "1.00", math: "1.02" });
  assert.equal(Math.round(score(balance("posts"), "code", "prompts").waiting * 100), 40);
  assert.deepEqual([share(14, "posts") * 64, share(14, "code") * 64].map((x) => x.toFixed(1)), ["0.6", "4.8"]);
});

test("the network, the copies and the drops that the text quotes are the stored ones", () => {
  const step = numbers["block 12, one step, microseconds per GPU"].code;
  assert.deepEqual([step["network, mean"], step["network, busiest"]].map(Math.round), [110, 185]);
  const missed = numbers["block 12, busiest after 32 copies for the same text"].code;
  assert.deepEqual([missed.expert, missed.copies, missed["times an even share, first half"].toFixed(1), missed["second half"].toFixed(1)], [6, 1, "0.7", "3.1"]);
  const range = (factor: string, text: string) => {
    const x = [2, 8, 12].map((b) => Math.round(numbers[`gapped, block ${b}, dropped`][factor][text] * 100));
    return [Math.min(...x), Math.max(...x)];
  };
  assert.deepEqual([range("1.25", "mixed"), range("1.25", "code"), range("2", "prose"), range("2", "code")], [[14, 18], [32, 37], [0, 2], [17, 21]]);
});

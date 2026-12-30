import assert from "node:assert/strict";
import { test } from "node:test";
import { model } from "#lib/tiny-llama.node.ts";
import { draw, piece, repeats, reshape, softmax, write } from "./model.ts";
import opening from "./opening.json" with { type: "json" };
import { MOST, START } from "./render.ts";

const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} and ${b}`);
const logs = (p: number[]) => p.map(Math.log);

test("the story drawn at build time is the one the model writes", () => {
  const steps = [...write(model, START.prompt, START, 1, MOST)];
  assert.deepEqual(steps.map((s) => s.token), opening.tokens);
  assert.deepEqual(steps.map((s) => piece(model, s.token)), opening.pieces);
  steps.forEach((s, i) => close(s.p, opening.p[i], 1e-3));
});

test("temperature raises each probability to the power 1/T", () => {
  const p = [0.5, 0.3, 0.15, 0.05];
  for (const T of [0.3, 0.7, 1, 1.5]) {
    const powers = p.map((x) => x ** (1 / T));
    const sum = powers.reduce((a, b) => a + b);
    reshape(logs(p), { temperature: T }).forEach((x, i) => close(x, powers[i] / sum));
  }
  assert.deepEqual([...reshape(logs(p), { temperature: 0 })], [1, 0, 0, 0]);
});

test("top-k and top-p keep what they say", () => {
  const p = [0.05, 0.5, 0.15, 0.3];
  const kept = (q: Float64Array) => Array.from(q.keys()).filter((i) => q[i] > 0);
  assert.deepEqual(kept(reshape(logs(p), { temperature: 1, topK: 2 })), [1, 3]);
  assert.deepEqual(kept(reshape(logs(p), { temperature: 1, topP: 0.4 })), [1]);
  assert.deepEqual(kept(reshape(logs(p), { temperature: 1, topP: 0.79 })), [1, 3]);
  assert.deepEqual(kept(reshape(logs(p), { temperature: 1, topP: 0.81 })), [1, 2, 3]);
  // The smallest set that reaches p, by trying every set of a random distribution.
  let seed = 7;
  const u = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let round = 0; round < 50; round++) {
    const q = softmax(Array.from({ length: 6 }, () => 4 * u()));
    const want = 0.3 + 0.6 * u();
    let least = 6;
    for (let set = 1; set < 64; set++) {
      const mass = [...q].reduce((s, x, i) => s + (set & (1 << i) ? x : 0), 0);
      if (mass >= want) least = Math.min(least, set.toString(2).replace(/0/g, "").length);
    }
    const out = reshape([...q].map(Math.log), { temperature: 1, topP: want });
    assert.equal(kept(out).length, least);
    close([...out].reduce((a, b) => a + b), 1);
  }
});

test("a penalty lowers both signs of logit", () => {
  const q = reshape([2, -2, 0], { temperature: 1, penalty: 1.2 }, [0, 1]);
  const want = softmax([2 / 1.2, -2.4, 0]);
  q.forEach((x, i) => close(x, want[i]));
});

test("draws follow the distribution", () => {
  const p = Float64Array.of(0.1, 0, 0.6, 0.3);
  const n = [0, 0, 0, 0];
  for (let i = 0; i < 1000; i++) n[draw(p, (i + 0.5) / 1000)]++;
  assert.deepEqual(n, [100, 0, 600, 300]);
});

test("a run counts as said before from its second time on", () => {
  assert.deepEqual(repeats([1, 2, 3, 4, 9, 1, 2, 3, 4]).map(Number), [0, 0, 0, 0, 0, 1, 1, 1, 1]);
  assert.deepEqual(repeats([1, 2, 3, 1, 2, 3]).map(Number), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(repeats([5, 5, 5, 5, 5]).map(Number), [0, 1, 1, 1, 1]);
});

test("the stories the text quotes are the ones its links write", () => {
  const told = (temperature: number, topP: number) => [...write(model, START.prompt, { temperature, topP }, 1, MOST)].map((s) => piece(model, s.token)).join("");
  assert.ok(told(1, 1).startsWith(", a big, original cat named Sammy. Sammy was a small dog who loved to play with."));
  assert.ok(told(0.5, 1).includes("Mommy gave her a point of points"));
  assert.ok(told(1, 0.9).startsWith(', "Hi, I is an old bunny.'));
});

test("the penalty, not the model, turns Lily into Timmy", () => {
  const opening = "Once upon a time, there was a little girl named Lily.";
  const knobs = { temperature: 0, penalty: 1.2 };
  const pieces = [...write(model, opening, knobs, 1, MOST)].map((s) => piece(model, s.token));
  const story = pieces.join("");
  const before = opening + story.slice(0, story.indexOf("Timmy, you need to be my tummy for dinner!"));
  assert.ok(before.endsWith('Lily\'s mom said, "'));
  const written = model.encode(before);
  const { logits, kv } = model.run(written);
  // Letters are in the vocabulary twice, as text and as bytes: take the one the model uses.
  const at = (p: Float64Array, s: string) => Array.from(p.keys()).filter((i) => piece(model, i) === s).sort((a, b) => p[b] - p[a])[0];
  const plain = softmax(logits);
  const cut = reshape(logits, { temperature: 1, penalty: 1.2 }, written);
  const [L, T] = [at(plain, "L"), at(plain, "T")];
  assert.equal(plain.indexOf(Math.max(...plain)), L);
  assert.equal(Math.round(100 * plain[L]), 50);
  assert.equal(Math.round(100 * cut[L]), 7);
  assert.equal(cut.indexOf(Math.max(...cut)), T);
  // And after that L, the rest of the name is the first choice too.
  const next = softmax(model.run([L], kv).logits);
  assert.equal(next.indexOf(Math.max(...next)), at(next, "ily"));
});

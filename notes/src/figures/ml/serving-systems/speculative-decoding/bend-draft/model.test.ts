import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAFTS, RULES, TARGET, WORDS, bend, overlap, random, replacement, sum, write, type Rule } from "./model.ts";

const close = (a: number, b: number, by: number, what = "") => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`);

// The same process with no sampling: go through every guess, both decisions and every replacement.
function exact(draft: number[], rule: Rule): number[] {
  const out = WORDS.map(() => 0);
  draft.forEach((d, x) => {
    if (!d) return;
    const keep = Math.min(1, TARGET[x] / d);
    out[x] += d * keep;
    replacement(draft, rule).forEach((r, y) => (out[y] += d * (1 - keep) * r));
  });
  return out;
}

const next = random(1);
const some = Array.from({ length: 200 }, () => {
  const v = WORDS.map(() => (next() < 0.25 ? 0 : next() ** 3));
  return sum(v) ? v.map((x) => x / sum(v)) : DRAFTS.poor;
});

test("the chances add up", () => {
  for (const v of [TARGET, ...Object.values(DRAFTS), ...some]) close(sum(v), 1, 1e-9);
});

test("filling the shortfall gives the target for every draft", () => {
  for (const d of [...Object.values(DRAFTS), ...some, TARGET]) exact(d, "left").forEach((x, i) => close(x, TARGET[i], 1e-9));
});

test("20,000 words match the exact chances", () => {
  for (const d of [...Object.values(DRAFTS), ...some.slice(0, 40), TARGET]) {
    for (const { id } of RULES) {
      const o = write(d, id);
      close(sum(o.kept) + sum(o.filled), 1, 1e-9);
      close(sum(o.kept), overlap(d), 0.018, "kept share");
      exact(d, id).forEach((x, i) => close(o.kept[i] + o.filled[i], x, 0.018, `${id} ${WORDS[i]}`));
    }
  }
});

test("bending keeps a distribution", () => {
  for (const d of [...some, DRAFTS.fridge]) {
    for (const v of [-1, 0, 0.3, 1, 2]) {
      const b = bend(d, 5, v);
      close(sum(b), 1, 1e-9);
      close(b[5], Math.max(0, Math.min(1, v)), 1e-9);
      assert.ok(b.every((x) => x >= 0));
    }
  }
  assert.deepEqual(bend(DRAFTS.fridge, 5, 0.5).slice(0, 5), [0.1, 0.1, 0.1, 0.1, 0.1]);
});

test("the text's numbers", () => {
  close(overlap(DRAFTS.poor), 0.52, 1e-9);
  close(exact(DRAFTS.poor, "again")[0], 0.28, 0.002);
  close(overlap(DRAFTS.close), 0.92, 1e-9);
  close(exact(DRAFTS.close, "again")[0], 0.454, 0.001);
  close(overlap(DRAFTS.fridge), 0.04, 1e-9);
  const shown = (d: number[], rule: Rule) => write(d, rule).kept.map((k, i) => Math.round((k + write(d, rule).filled[i]) * 100));
  assert.equal(shown(DRAFTS.poor, "again")[0], 28);
  assert.equal(shown(DRAFTS.close, "again")[0], 45);
  for (const d of Object.values(DRAFTS)) assert.deepEqual(shown(d, "left"), [42, 22, 14, 11, 7, 4]);
});

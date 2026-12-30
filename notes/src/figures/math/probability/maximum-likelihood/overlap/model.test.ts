import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FIRST, SECOND, estimate, found, likelihood } from "./model.ts";
import { view } from "./render.ts";

test("the chances of all overlaps add up to 1 for any total", () => {
  for (const total of [12, 16, 20, 57, 400]) {
    let sum = 0;
    for (let both = 0; both <= FIRST; both++) sum += likelihood(total, both);
    assert.ok(Math.abs(sum - 1) < 1e-10, `${total}: ${sum}`);
  }
});

test("the chance agrees with drawing the second list one bug at a time", () => {
  // Dynamic programming over the 12 draws, without any binomial coefficient.
  const total = 23;
  let p = [1];
  for (let drawn = 0; drawn < SECOND; drawn++) {
    const next = Array(p.length + 1).fill(0);
    p.forEach((q, shared) => {
      const hit = Math.max(0, FIRST - shared) / (total - drawn);
      next[shared + 1] += q * hit;
      next[shared] += q * (1 - hit);
    });
    p = next;
  }
  for (let both = 0; both <= FIRST; both++) assert.ok(Math.abs(p[both] - likelihood(total, both)) < 1e-12);
});

test("the best totals and the range are those a search finds, and those of check.txt", () => {
  const text = readFileSync(new URL("../../../../../../content/math/probability/maximum-likelihood-experiments/check.txt", import.meta.url), "utf8");
  for (let both = 0; both <= FIRST; both++) {
    const e = estimate(both);
    const line = text.match(new RegExp(`overlap +${both}: found (\\d+), top (\\w+), .* from (\\d+) to (\\w+)`))!;
    assert.equal(found(both), Number(line[1]));
    assert.equal(String(e.best.at(-1) ?? "None"), line[2]);
    assert.equal(e.low, Number(line[3]));
    assert.equal(e.high === Infinity ? "None" : String(e.high), line[4]);
    if (both === 0) continue;
    const all = Array.from({ length: 300 }, (_, n) => likelihood(n, both));
    const top = Math.max(...all);
    const ties = all.flatMap((p, n) => (p > top * (1 - 1e-9) ? [n] : []));
    assert.deepEqual(e.best, ties);
  }
});

test("without a shared bug the curve only rises", () => {
  for (let n = 23; n < 3000; n++) assert.ok(likelihood(n, 0) > likelihood(n - 1, 0));
});

test("the words fit every overlap", () => {
  assert.match(view(6).best, /19 and 20/);
  assert.match(view(6).unseen, /0 to 18/);
  assert.match(view(0).best, /none/);
  for (let both = 0; both <= FIRST; both++) assert.doesNotMatch(JSON.stringify(view(both)), /NaN|Infinity|undefined/);
});

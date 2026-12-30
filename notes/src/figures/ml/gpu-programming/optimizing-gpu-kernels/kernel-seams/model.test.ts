// Against a tally written out by hand in Python (make_seams.py).
import assert from "node:assert/strict";
import { test } from "node:test";
import tally from "./tally.json" with { type: "json" };
import { OPS, READ, WRITE, apart, kernel, kernels, total, usual, type Work } from "./model.ts";
import { barsHtml, chainHtml, render } from "./render.ts";

const same = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, b), `${what}: ${a}, not ${b}`);
// The tally's prompts of several requests are not one longer prompt, so only batches of one compare.
const cases = tally.filter((t) => t.batch === 1).map((t) => ({ ...t, work: (t.phase === "decode" ? { tokens: 1, cached: t.len } : { tokens: t.len, cached: 0 }) as Work }));

test("each operator, and the usual five kernels, match the tally", () => {
  assert.equal(cases.length, 6);
  for (const c of cases) {
    c.ops.forEach(([id, flop, elements], i) => {
      assert.equal(OPS[i].id, id);
      same(kernel(c.work, i, i).flop, flop as number, `${id} flop`);
      same(kernel(c.work, i, i).bytes, (elements as number) * 2, `${id} bytes`);
    });
    const five = kernels(usual());
    assert.equal(five.length, 5);
    c.common.forEach(([flop, elements], k) => {
      same(kernel(c.work, ...five[k]).flop, flop, `kernel ${k} flop`);
      same(kernel(c.work, ...five[k]).bytes, elements * 2, `kernel ${k} bytes`);
    });
  }
});

test("joining any seam of any partition never adds time", () => {
  for (let bits = 0; bits < 1024; bits++) {
    const joined = apart().map((_, i) => ((bits >> i) & 1) === 1);
    for (let i = 0; i < joined.length; i++) {
      if (joined[i]) continue;
      const more = joined.map((j, k) => j || k === i);
      for (const w of [WRITE, READ]) assert.ok(total(w, more).run <= total(w, joined).run * (1 + 1e-12));
    }
  }
});

test("the totals the text gives", () => {
  assert.equal(total(READ, apart()).run.toFixed(0), "2037");
  assert.equal(total(READ, usual()).run.toFixed(0), "1816");
  assert.ok(total(WRITE, apart()).run - total(WRITE, usual()).run < 0.1);
  assert.ok(Math.abs(READ.tokens * 2 * 4096 - 33.6e6) < 0.1e6, "33 MB a row of the stream");
  // With arithmetic at 0.55 of its peak, joining the usual six saves 6% and not 11%.
  const slow = (joined: boolean[]) => kernels(joined).reduce((n, k) => {
    const { flop, bytes } = kernel(READ, ...k);
    return n + Math.max(flop / 0.55 / 989e6, bytes / 3.35e6) + 0.9;
  }, 0);
  assert.equal((1 - slow(usual()) / slow(apart())).toFixed(2), "0.06");
  same(total(WRITE, apart()).launch - total(WRITE, usual()).launch, 5.4, "six launches");
});

test("markup", () => {
  assert.equal(chainHtml(apart(), true).match(/ks-kernel/g)?.length, 11);
  assert.equal(chainHtml(usual(), true).match(/data-seam/g)?.length, 10);
  assert.match(barsHtml(apart()), /in 11 kernels/);
  assert.match(barsHtml(apart()), /Nothing joined/);
  // Attention with its projection: nothing saved but a launch, and no "0.0 µs".
  const pair = barsHtml(apart().map((_, i) => i === 3));
  assert.match(pair, /2\.05 ms, as before/);
  assert.doesNotMatch(pair, /0\.0 µs|2\.05 ms instead/);
  assert.match(render(), /disabled/);
});

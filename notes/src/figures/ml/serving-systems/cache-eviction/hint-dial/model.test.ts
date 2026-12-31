import assert from "node:assert/strict";
import { test } from "node:test";
import { BEST, LEVELS, LRU, SIZES, breakEven, gain, parse, told } from "./model.ts";
import { areas, render } from "./render.ts";

const KINDS = ["ranks", "lapses"] as const;
const close = 0.002; // two seeds, four decimals

test("nothing reuses more than the best possible, and more memory never hurts the rails", () => {
  SIZES.forEach((_, k) => {
    assert.ok(LRU[k] <= BEST[k] + 1e-4);
    if (k) assert.ok(LRU[k] >= LRU[k - 1] && BEST[k] >= BEST[k - 1] - 1e-4);
    for (const kind of KINDS) LEVELS.forEach((_, i) => assert.ok(told(kind, i)[k] <= BEST[k] + 1e-4));
  });
});

test("a worse hint never helps", () => {
  for (const kind of KINDS)
    LEVELS.forEach((_, i) => i && told(kind, i).forEach((s, k) => assert.ok(s <= told(kind, i - 1)[k] + close, `${kind} ${LEVELS[i]} at ${SIZES[k]}`)));
});

test("the shaded areas cover gains with green and losses with red", () => {
  assert.equal(areas(BEST).less, "");
  assert.equal(areas(LRU.map((s) => s - 0.01)).more, "");
});

test("a state the text can name", () => {
  assert.deepEqual(parse("ranks 0"), { kind: "ranks", step: 0 });
  assert.throws(() => parse("ranks 7"));
  assert.equal(gain("lapses", 0).length, SIZES.length);
  assert.match(render(), /always correct|wrong for/);
});

test("a mark that lapses never costs a point when one request in five is marked wrong", () => {
  gain("lapses", LEVELS.indexOf(20)).forEach((g, k) => assert.ok(g >= 0, `${SIZES[k]} GiB: ${g}`));
});

test("what the text says of 256 and 512 GiB", () => {
  const [at256, at512] = [SIZES.indexOf(256), SIZES.indexOf(512)];
  const wrong = LEVELS.indexOf(20);
  assert.deepEqual([gain("ranks", 0)[at256], gain("ranks", wrong)[at256], gain("ranks", wrong)[at512], gain("lapses", wrong)[at256]], [16, 0, -5, 5]);
  assert.deepEqual(LEVELS.map((_, i) => told("ranks", i)[SIZES.indexOf(64)]), LEVELS.map((_, i) => told("lapses", i)[SIZES.indexOf(64)]));
});

test("where the marks stop paying", () => {
  const near = (kind: "ranks" | "lapses", gib: number) => Math.round(breakEven(kind, SIZES.indexOf(gib))! / 5) * 5;
  assert.deepEqual([64, 256, 512].map((g) => near("ranks", g)), [30, 20, 15]);
  assert.deepEqual([64, 256, 512].map((g) => near("lapses", g)), [30, 35, 40]);
});

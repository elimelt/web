import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BEST, MOST, PROFIT, RULES, mix, parse, third } from "./model.ts";
import { clip, crosses, layout } from "./render.ts";

const { bakery } = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/optimization/linear-programming-experiments/reference.json", import.meta.url), "utf8"));

const settings: number[][] = [];
for (let a = 0; a <= MOST; a++) for (let b = 0; b <= MOST; b++) for (let c = 0; c <= MOST; c++) settings.push([a, b, c]);

test("the best plan and the multipliers that prove it are HiGHS's", () => {
  assert.equal(bakery.best, BEST.value);
  assert.deepEqual(bakery.point, [BEST.x, BEST.y]);
  assert.equal(mix(bakery.multipliers).ceiling, 3 * BEST.value);
});

test("no setting proves a ceiling below any plan, and only one reaches 13", () => {
  let most = 0;
  for (let x = 0; x <= 4; x += 0.05) for (let y = 0; y <= 3; y += 0.05) if (RULES.every((r) => r.x * x + r.y * y <= r.limit + 1e-9)) most = Math.max(most, PROFIT.x * x + PROFIT.y * y);
  assert.ok(Math.abs(most - BEST.value) < 0.01, `${most}`);
  const proved = settings.filter((s) => mix(s).ceiling !== null);
  assert.ok(proved.every((s) => mix(s).ceiling! >= 3 * BEST.value));
  assert.deepEqual(proved.filter((s) => mix(s).ceiling === 3 * BEST.value), [[4, 1, 0]]);
});

test("with one multiplier held, no setting goes below HiGHS's lowest ceiling", () => {
  for (const [i, k, low] of bakery.ceilings) {
    const mine = settings.filter((s) => s[i] === k && mix(s).ceiling !== null).map((s) => mix(s).ceiling! / 3);
    if (low === null) assert.equal(mine.length, 0);
    else assert.ok(!mine.length || Math.min(...mine) >= low - 1e-6, `${i} ${k}`);
  }
});

test("what the text says about the figure's settings", () => {
  const top = (s: string) => mix(parse(s)).ceiling;
  assert.equal(top("2 0 0"), 48);
  assert.equal(top("0 3 0"), 63);
  assert.equal(top("1 1 0"), 45);
  assert.equal(top("4/3 1/3 0"), 39);
  assert.equal(top("0 0 3"), null);
  assert.equal(top("1 0 0"), null);
  assert.equal(top("3/2 0 0"), null);
});

test("oven and work alone always give a line through the best plan", () => {
  for (const [a, b] of settings) {
    const m = mix([a, b, 0]);
    assert.equal(m.x * BEST.x + m.y * BEST.y, m.limit);
  }
});

test("thirds and clipped lines", () => {
  assert.deepEqual([0, 3, 4, 13].map(third), ["0", "1", "4/3", "13/3"]);
  assert.deepEqual(parse("4/3 1/3 0"), [4, 1, 0]);
  assert.deepEqual(clip(2, 1, 8), [0, 8, 4, 0]);
  assert.equal(clip(0, 0, 0), null);
  assert.equal(clip(3, 2, 60), null);
});

test("no line runs through another line's name, at any setting", () => {
  for (const s of settings) {
    const { segs, labels } = layout(mix(s));
    for (const name of Object.keys(segs)) if (name !== "sum" || mix(s).ceiling !== 3 * BEST.value) assert.ok(labels.some((l) => l.of === name), `${s} has no name for ${name}`);
    for (const l of labels) for (const [name, seg] of Object.entries(segs)) if (l.of !== "region") assert.ok(!crosses(seg, l.box), `${s}: ${name} runs through ${l.words}`);
    labels.forEach((a, i) => labels.slice(i + 1).forEach((b) => assert.ok(a.box.left >= b.box.right || b.box.left >= a.box.right || a.box.top >= b.box.bottom || b.box.top >= a.box.bottom, `${s}: ${a.words} on ${b.words}`)));
  }
});

test("a ceiling above 13 is never written beside the best plan", () => {
  const x = 26 + 34 * BEST.x, y = 24 + 34 * (8.5 - BEST.y);
  for (const s of settings) {
    const top = layout(mix(s)).labels.find((l) => l.of === "top");
    if (!top || mix(s).ceiling === 3 * BEST.value) continue;
    const { left, right, top: high, bottom } = top.box;
    assert.ok(Math.max(left - x, x - right, high - y, y - bottom) > 10, `${s}: ${top.words}`);
  }
});

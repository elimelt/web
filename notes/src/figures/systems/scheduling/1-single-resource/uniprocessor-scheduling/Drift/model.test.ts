import assert from "node:assert/strict";
import { test } from "node:test";
import { STEP, TURNS, lottery, shareAt, spread, strideWorst } from "./model.ts";
import { FIRST } from "./render.ts";

test("the lottery's error has the binomial's spread at every length", () => {
  const runs = Array.from({ length: 1500 }, (_, s) => lottery(s + 1));
  for (const k of [100, 1000, TURNS]) {
    const at = runs.map((r) => r[k / STEP]);
    const inside = at.filter((e) => Math.abs(e) <= spread(k)).length / runs.length;
    assert.ok(inside > 0.93 && inside < 0.975, `${k}: ${inside}`);
  }
});

test("stride never strays a whole turn", () => assert.equal(strideWorst(), 0.75));

test("the opening run ends further away in turns and closer in share", () => {
  const r = lottery(FIRST);
  const at = (k: number) => Math.abs(r[k / STEP]);
  assert.deepEqual([shareAt(r[100 / STEP], 100), r[100 / STEP], shareAt(r[TURNS / STEP], TURNS).toFixed(1), r[TURNS / STEP]], [70, -5, "75.3", 30]);
  assert.ok(at(TURNS) > 3 * at(100));
  assert.ok(Math.abs(shareAt(at(TURNS), TURNS) - 75) < Math.abs(shareAt(at(100), 100) - 75) / 3);
});

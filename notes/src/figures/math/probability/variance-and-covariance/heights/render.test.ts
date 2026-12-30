import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { groups, line, render, spread } from "./render.ts";

const printed = readFileSync(path.join(import.meta.dirname, "../../../../../../content/math/probability/variance-and-covariance-experiments/checks.txt"), "utf8");

test("the drawn averages, line and triangle are the ones checks.py found", () => {
  groups.forEach((g, k) => {
    const [, sons, average] = printed.match(new RegExp(`\\n  ${64 + k} +(\\d+)  ([\\d.]+)\\n`))!;
    assert.equal(g.sons, +sons);
    assert.ok(Math.abs(g.average - +average) < 0.0051);
  });
  assert.equal(groups.reduce((s, g) => s + g.sons, 0), 481);
  assert.ok(printed.includes(`best line: ${line.slope.toFixed(3)} in`));
  assert.ok(printed.includes(`as lengths ${spread.all.toFixed(2)}, ${spread.within.toFixed(2)}, ${spread.between.toFixed(2)}`));
  assert.ok(Math.abs(spread.all ** 2 - spread.within ** 2 - spread.between ** 2) < 1e-9);
});

test("all dots are inside the drawing", () => {
  const d = render().match(/class="hs-dots" d="([^"]+)"/)![1];
  const points = [...d.matchAll(/M([\d.-]+) ([\d.-]+)h0/g)];
  assert.equal(points.length, 481);
  for (const [, x, y] of points) assert.ok(+x > 0 && +x < 315 && +y > 0 && +y < 315, `${x} ${y}`);
});

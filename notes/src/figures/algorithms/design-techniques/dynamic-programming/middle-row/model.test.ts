import assert from "node:assert/strict";
import { test } from "node:test";
import { crossing, path, strings } from "./model.ts";

/** Edit distance by plain recursion with a cache, on suffixes. */
function distance(x: string, y: string): number {
  const memo = new Map<number, number>();
  const go = (i: number, j: number): number => {
    if (i === x.length) return y.length - j;
    if (j === y.length) return x.length - i;
    const key = i * 1000 + j;
    if (!memo.has(key)) memo.set(key, x[i] === y[j] ? go(i + 1, j + 1) : 1 + Math.min(go(i + 1, j + 1), go(i + 1, j), go(i, j + 1)));
    return memo.get(key)!;
  };
  return go(0, 0);
}

function costOf(x: string, y: string, points: [number, number][]): number {
  let cost = 0;
  for (let k = 1; k < points.length; k++) {
    const [[a, b], [c, d]] = [points[k - 1], points[k]];
    if (c - a === 1 && d - b === 1) cost += x[a] === y[b] ? 0 : 1;
    else cost += c - a + d - b;
    assert.ok(c >= a && d >= b && (c === a || d === b || (c - a === 1 && d - b === 1)));
  }
  return cost;
}

test("the crossing lies on a cheapest path, and the path costs the edit distance", () => {
  let s = 5;
  const word = () => Array.from({ length: (s = (s * 48271) % 2147483647) % 14 }, () => "abc"[(s = (s * 48271) % 2147483647) % 3]).join("");
  for (const [x, y] of [strings(), ...Array.from({ length: 400 }, (): [string, string] => [word(), word()])]) {
    const want = distance(x, y);
    assert.equal(crossing(x, y).cost, want);
    assert.equal(costOf(x, y, path(x, y)), want);
  }
});

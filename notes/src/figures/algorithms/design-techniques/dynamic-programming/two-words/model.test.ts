import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { X, Y, meeting, path, table } from "./model.ts";

/** Edit distance by plain recursion with a cache, on endings. */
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

function lined(x: string, y: string, cells: [number, number][]): { top: string; bottom: string; cost: number } {
  let [top, bottom, cost] = ["", "", 0];
  for (let k = 1; k < cells.length; k++) {
    const [[a, b], [c, d]] = [cells[k - 1], cells[k]];
    assert.ok(c - a <= 1 && d - b <= 1 && c - a + d - b >= 1);
    top += c > a ? x[a] : "-";
    bottom += d > b ? y[b] : "-";
    cost += top.at(-1) === bottom.at(-1) ? 0 : 1;
  }
  return { top, bottom, cost };
}

const pairs: [string, string][] = [[X, Y]];
let s = 5;
const next = () => (s = (s * 48271) % 2147483647);
const word = () => Array.from({ length: next() % 14 }, () => "abc"[next() % 3]).join("");
for (let k = 0; k < 400; k++) pairs.push([word(), word()]);

test("table, path and meeting row agree with the recursion", () => {
  for (const [x, y] of pairs) {
    const want = distance(x, y);
    assert.equal(table(x, y)[x.length][y.length], want);
    assert.equal(lined(x, y, path(x, y)).cost, want);
    const { row, column, sum } = meeting(x, y);
    assert.equal(sum[column], want);
    for (let j = 0; j <= y.length; j++) assert.equal(sum[j], distance(x.slice(0, row), y.slice(0, j)) + distance(x.slice(row), y.slice(j)));
  }
});

test("the path is the alignment that the note's program returns", () => {
  const ref = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/design-techniques/dp-harness/align_fixtures.json", import.meta.url), "utf8"));
  assert.equal(ref[0].x, X);
  for (const f of ref.filter((f: { gap: number; mismatch: number }) => f.gap === 1 && f.mismatch === 1)) {
    const { top, bottom } = lined(f.x, f.y, path(f.x, f.y));
    assert.deepEqual([top, bottom], [f.top, f.bottom]);
  }
});

test("the drawn path goes through the crossing, and no other column ties with it", () => {
  const { row, column, sum } = meeting(X, Y);
  assert.ok(path(X, Y).some(([i, j]) => i === row && j === column));
  assert.equal(sum.filter((c) => c === sum[column]).length, 1);
});

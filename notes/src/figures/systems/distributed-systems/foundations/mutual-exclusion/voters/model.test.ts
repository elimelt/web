import assert from "node:assert/strict";
import { test } from "node:test";
import { A, LEAST, N, SHAPES, SIDE, col, judge, listOf, row } from "./model.ts";

const everyPairMeets = (shape: number[]) => {
  const lists = Array.from({ length: N }, (_, m) => new Set(listOf(shape, m)));
  return lists.every((x) => lists.every((y) => [...x].some((v) => y.has(v))));
};

function* choose(from: number[], k: number): Generator<number[]> {
  if (!k) yield [];
  else for (let i = 0; i <= from.length - k; i++) for (const rest of choose(from.slice(i + 1), k - 1)) yield [from[i], ...rest];
}

test("A's own list is the shape, and every machine is on as many lists as it asks", () => {
  for (const shape of Object.values(SHAPES)) {
    assert.deepEqual(listOf(shape, A), shape);
    const asked = Array(N).fill(0);
    for (let m = 0; m < N; m++) {
      assert.ok(listOf(shape, m).includes(m));
      for (const v of listOf(shape, m)) asked[v]++;
    }
    assert.ok(asked.every((x) => x === shape.length));
  }
});

test("the verdict from A alone is the verdict over all pairs", () => {
  for (let i = 0; i < 400; i++) {
    const shape = [A, ...Array.from({ length: N }, (_, m) => m).filter((m) => m !== A && (m * 7919 + i * 104729) % 101 < 20 + (i % 30))];
    assert.equal(judge(shape).apart.length === 0, everyPairMeets(shape));
  }
});

test("row fails, row and column and the six work, and nothing shorter does", () => {
  assert.equal(judge(SHAPES.row).apart.length, 20);
  assert.equal(judge(SHAPES.cross).apart.length, 0);
  assert.equal(judge(SHAPES.six).apart.length, 0);
  assert.equal(SHAPES.six.length, LEAST);
  const others = Array.from({ length: N }, (_, m) => m).filter((m) => m !== A);
  for (const four of choose(others, LEAST - 2)) assert.ok(judge([A, ...four]).apart.length > 0);
  let six = 0;
  for (const five of choose(others, LEAST - 1)) if (!judge([A, ...five]).apart.length) six++;
  assert.equal(six, 960);
});

test("six dead machines can stop the lists of six, five can't; row and column fall to five, never to four", () => {
  const all = Array.from({ length: N }, (_, m) => m);
  const stops = (shape: number[], dead: number[]) => all.every((m) => listOf(shape, m).some((v) => dead.includes(v)));
  assert.ok(stops(SHAPES.six, SHAPES.six));
  assert.ok(stops(SHAPES.cross, SHAPES.row));
  for (const five of choose(all, 5)) {
    assert.ok(!stops(SHAPES.six, five));
    // With row and column, the dead stop everyone when they touch every row or every column.
    assert.equal(stops(SHAPES.cross, five), [row, col].some((of) => new Set(five.map(of)).size === SIDE));
  }
  for (const four of choose(all, 4)) assert.ok(!stops(SHAPES.cross, four));
  assert.equal(SIDE, 5);
});

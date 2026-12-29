import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAINS, blocks, join, orders } from "./model.ts";

/** The textbook dynamic program, which never lists an order. */
function cheapest(d: number[]): number {
  const n = d.length - 1;
  const c = Array.from({ length: n }, () => Array(n).fill(0));
  for (let len = 2; len <= n; len++)
    for (let i = 0; i + len <= n; i++) {
      const j = i + len - 1;
      c[i][j] = Infinity;
      for (let k = i; k < j; k++) c[i][j] = Math.min(c[i][j], c[i][k] + c[k + 1][j] + d[i] * d[k + 1] * d[j + 1]);
    }
  return c[0][n - 1];
}
const fromLoss = (d: number[]) => d.slice(1, -1).reduce((s, x, k) => s + d[0] * x * d[k + 2], 0);
const total = (sizes: number[], order: string) => orders(sizes).find((o) => o.order === order)!.total;

test("the numbers the page prints", () => {
  const { loss, waist } = CHAINS;
  assert.equal(orders(loss.sizes).length, 5);
  assert.equal(total(loss.sizes, "((AB)C)D"), 668_672);
  assert.equal(orders(loss.sizes)[0].order, "((AB)C)D");
  assert.equal(total(loss.sizes, "A(B(CD))"), 209_542_816);
  assert.equal(orders(loss.sizes).at(-1)!.order, "A(B(CD))");
  assert.equal(total(waist.sizes, "((AB)C)D"), 270_000);
  assert.equal(total(waist.sizes, "A(B(CD))"), 270_000);
  assert.deepEqual(orders(waist.sizes)[0], { order: "(AB)(CD)", steps: [10_000, 10_000, 5_000], total: 25_000 });
});

test("agrees with the dynamic program on random chains", () => {
  let s = 7;
  const rnd = (k: number) => 1 + ((s = (s * 48271) % 2147483647) % k);
  for (let t = 0; t < 300; t++) {
    const d = Array.from({ length: 3 + (t % 4) }, () => rnd(9));
    assert.equal(orders(d)[0].total, cheapest(d), d.join());
  }
});

test("a row pushed from the loss is never beaten when every other size is at least 2", () => {
  const go = (d: number[], left: number) => {
    if (!left) return assert.equal(cheapest(d), fromLoss(d), d.join());
    for (const x of [2, 3, 5, 9]) go([...d, x], left - 1);
  };
  for (let n = 2; n <= 6; n++) go([1], n);
  assert.ok(cheapest([1, 1, 1, 2, 1]) < fromLoss([1, 1, 1, 2, 1]), "and the condition is needed");
  const thin = orders([1, 1, 1000, 1]);
  assert.deepEqual(thin.map((o) => [o.order, o.total]), [["A(BC)", 1001], ["(AB)C", 2000]]);
});

test("the row meets every weight of the classifier once", () => {
  const [, ...layers] = blocks(CHAINS.loss.sizes);
  assert.equal(layers.reduce((s, l) => s + l.rows * l.cols, 0), total(CHAINS.loss.sizes, "((AB)C)D"));
});

test("swapping PQ for two row steps always saves", () => {
  for (let a = 2; a < 12; a++) for (let c = 2; c < 12; c++) for (let b = 1; b < 12; b++) assert.ok(a * b + b * c < a * b * c + a * c);
});

test("joining keeps the outer sizes", () => {
  const { row, cost } = join(blocks([1, 10, 512]), 0);
  assert.deepEqual([row, cost], [[{ name: "AB", rows: 1, cols: 512 }], 5120]);
});

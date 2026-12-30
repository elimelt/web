import assert from "node:assert/strict";
import { test } from "node:test";
import { NAMES, backward, check, checkAll, blank, forward, load, wrong, type Mistake, type NetJson } from "./model.ts";
import net from "./net.json" with { type: "json" };
import reference from "./reference.json" with { type: "json" };

const json = net as unknown as NetJson;
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

test("the loss is NumPy's", () => near(forward(load(json)).loss, reference.none.loss, 1e-12));

for (const m of ["none", "mask", "axis", "transpose", "frozen", "extra", "sum", "sign"] as Mistake[]) {
  test(`${m}: the derivatives and the count of wrong ones are NumPy's`, () => {
    const g = backward(load(json), m);
    const ref = reference[m as keyof typeof reference];
    for (const n of NAMES) {
      near(Array.from(g[n]).reduce((s, v) => s + v, 0), ref.sum[n]);
      near(Array.from(g[n]).reduce((s, v) => s + v * v, 0), ref.square[n]);
    }
    assert.deepEqual(wrong(checkAll(load(json), m)), Object.fromEntries(NAMES.map((n) => [n, ref.wrong[n]])));
  });
}

test("random numbers on the way back (this page draws its own) spoil the first layer only", () => {
  assert.deepEqual(wrong(checkAll(load(json), "random")), Object.fromEntries(NAMES.map((n) => [n, reference.random.wrong[n]])));
});

test("right code fails nearly everywhere in 32 bits", () => {
  const w = wrong(checkAll(load(json, true), "none"));
  assert.ok(w.W1 > 3700 && w.W2 > 600, JSON.stringify(w));
});

test("the silent unit's row and column, and four black pixels, are blank", () => {
  const m = checkAll(load(json), "none");
  const rows = Array.from({ length: 64 }, (_, j) => m.W1.slice(j * 64, j * 64 + 64).every((v) => v === 0));
  const cols = Array.from({ length: 64 }, (_, i) => Array.from({ length: 64 }, (_, j) => m.W1[j * 64 + i]).every((v) => v === 0));
  assert.equal(rows.filter(Boolean).length, 1);
  assert.equal(cols.filter(Boolean).length, 4);
  const silent = rows.indexOf(true);
  assert.ok(Array.from({ length: 10 }, (_, k) => m.W2[k * 64 + silent]).every((v) => v === 0));
});

test("the check leaves the weights as they were", () => {
  const n = load(json);
  const before = Float64Array.from(n.p.W1);
  for (const _ of check(n, "none", blank()));
  assert.deepEqual(n.p.W1, before);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { LONGEST, RULES, parse, run } from "./model.ts";
import { START, render, rowsHtml } from "./render.ts";

const every: number[][] = [];
for (let a = 1; a <= LONGEST; a++) for (let b = 1; b <= LONGEST; b++) for (let c = 1; c <= LONGEST; c++) every.push([a, b, c]);
const average = (rule: Parameters<typeof run>[0], l: number[]) => run(rule, l).average;

test("the averages the text states", () => {
  assert.deepEqual(RULES.map((r) => average(r.id, [10, 10, 10])), [20, 29, 20]);
  assert.deepEqual(RULES.map((r) => average(r.id, [10, 1, 1])), [11, 17 / 3, 5]);
  assert.deepEqual(RULES.map((r) => average(r.id, [1, 1, 10])), [5, 5, 5]);
});

test("each rule agrees with a formula worked out another way", () => {
  for (const l of every) {
    // Arrival order: a job waits for all of those before it.
    assert.deepEqual(run("arrival", l).finish, [l[0], l[0] + l[1], l[0] + l[1] + l[2]]);
    // Turns: until job i ends, every other job j gets min(l[j], l[i]) units if
    // it goes earlier in the round and min(l[j], l[i] - 1) if later.
    assert.deepEqual(run("turns", l).finish, l.map((n, i) => n + l.reduce((s, m, j) => s + (j === i ? 0 : Math.min(m, j < i ? n : n - 1)), 0)));
    // Shortest first is the best of all six orders.
    const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    const best = Math.min(...orders.map(([x, y, z]) => (3 * l[x] + 2 * l[y] + l[z]) / 3));
    assert.ok(Math.abs(average("shortest", l) - best) < 1e-9);
  }
});

test("the processor does the same work under every rule", () => {
  for (const l of every) for (const r of RULES) {
    const { slots } = run(r.id, l);
    assert.deepEqual([0, 1, 2].map((j) => slots.filter((s) => s === j).length), l);
  }
});

test("taking turns stays under twice the best average; arrival order doesn't", () => {
  const worst = (rule: "turns" | "arrival") => Math.max(...every.map((l) => average(rule, l) / average("shortest", l)));
  assert.ok(worst("turns") < 2);
  assert.equal(worst("arrival"), 2.2);
});

test("states from the text and stray input stay in range", () => {
  assert.deepEqual(parse("10,10,10"), [10, 10, 10]);
  assert.deepEqual(parse("99,-4,x"), [10, 1, 1]);
  assert.deepEqual(parse(""), [1, 1, 1]);
});

test("the page opens with a finished drawing", () => {
  assert.ok(render().includes(rowsHtml(START)));
  assert.match(rowsHtml(START), /A at 12, B at 2, C at 3/);
});

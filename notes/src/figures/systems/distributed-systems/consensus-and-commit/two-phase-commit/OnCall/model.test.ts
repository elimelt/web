import assert from "node:assert/strict";
import test from "node:test";
import { cases, TOTAL } from "./model.ts";
import { render } from "./render.ts";

const sum = ([a, b]: [number, number]) => a + b;

test("Elko is in doubt after three lines, and neither command is right after all of them", () => {
  assert.equal(cases.length, 3);
  assert.deepEqual(cases.map((c) => sum(c.after.rollback) === TOTAL), [true, false, false]);
  assert.deepEqual(cases.map((c) => sum(c.after.commit) === TOTAL), [false, true, true]);
  assert.deepEqual(cases.map((c) => sum(c.after.recover) === TOTAL), [true, true, true]);
  assert.deepEqual(cases.map((c) => c.decided), [false, true, true]);
});

test("recover() moves the crates exactly when the decision was on disk", () => {
  for (const c of cases) assert.deepEqual(c.after.recover, c.decided ? [48, 52] : [60, 40]);
});

test("the drawing has every case", () => {
  const html = render();
  assert.equal(html.match(/class="oc-bar"/g)?.length, 9);
  assert.match(html, /88: 12 crates lost/);
  assert.match(html, /112: 12 counted twice/);
});

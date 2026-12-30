import assert from "node:assert/strict";
import { test } from "node:test";
import { GAP, SPAN, WAIT, answers, loads } from "./model.ts";
import { render } from "./render.ts";

test("loads under way at any moment follow Little's law: wait over gap", () => {
  const all = loads(GAP);
  let sum = 0;
  for (let t = 0.05; t < SPAN; t += 0.1) sum += all.filter((l) => l.start <= t && t < l.end).length;
  assert.ok(Math.abs(sum / (SPAN * 10) - WAIT / GAP) < 0.15, `${sum / (SPAN * 10)} against ${WAIT / GAP}`);
  assert.equal(Math.max(...all.map((l) => l.lane)) + 1, Math.ceil(WAIT / GAP));
});

test("no lane holds two loads at once", () => {
  for (const gap of [GAP, WAIT, 20, 3])
    for (const a of loads(gap)) for (const b of loads(gap)) if (a.lane === b.lane && a.start < b.start) assert.ok(a.end <= b.start + 1e-9);
});

test("answers in the window: 25 against 2", () => {
  assert.equal(answers(loads(GAP)).length, 25);
  assert.equal(answers(loads(WAIT)).length, 2);
  assert.doesNotMatch(render(), /NaN|undefined/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { granted, opening, passed, pays, readout, trail, TRUE_ANGLE, type Rule } from "./render.ts";

const at = (rule: Rule, claim: number) => ({ ...opening(), rule, claim });

test("the numbers the text gives", () => {
  const show = (rule: Rule, claim: number) => granted(at(rule, claim)).flat().map((x) => Math.round(x * 100));
  // builds CPU, builds memory, search CPU, search memory
  assert.deepEqual(show("largest", TRUE_ANGLE), [67, 33, 13, 67]);
  assert.deepEqual(show("largest", 56), [60, 30, 40, 60]);
  assert.deepEqual(show("market", TRUE_ANGLE), [89, 44, 11, 56]);
  assert.deepEqual(show("market", 56), [50, 25, 50, 74]);
  assert.equal(Math.round(pays(at("largest", 56)) * 100), 90);
  assert.equal(Math.round(pays(at("market", 56)) * 100), 133);
});

test("no claim beats the truth under largest shares; 56 degrees is the best under market prices", () => {
  const claims = Array.from({ length: 83 }, (_, i) => i + 4);
  for (const c of claims) assert.ok(pays(at("largest", c)) <= 1 + 1e-9);
  assert.equal(claims.reduce((a, b) => (pays(at("market", b)) > pays(at("market", a)) ? b : a)), 56);
});

test("the trail holds what was passed, and the words agree with the number", () => {
  const s = opening();
  passed(s.tried.largest, 56, 40.4);
  assert.equal(s.tried.largest.size, 17);
  assert.match(trail(s), /polyline class="dq-tried dq-largest"/);
  assert.match(readout(at("largest", 56)), /The lie costs/);
  assert.match(readout(at("market", 56)), /The lie pays/);
  assert.match(readout(at("market", TRUE_ANGLE)), /The truth/);
});

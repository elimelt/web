import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LINES, NONE, RARITY, SIGN_INS, START, TOTALS, count, parse } from "./model.ts";
import { marks, render, rowsHtml, sumHtml } from "./render.ts";

const rates = readFileSync(new URL("../../../../../../../content/systems/security/red-and-blue/alerts-and-base-rates-experiments/rates.txt", import.meta.url), "utf8");

test("the figure counts what day.py counted", () => {
  const table = [...rates.split("Why")[0].matchAll(/^ +(\d+) +(\d+) +(\d+) +([\d.]+)$/gm)];
  assert.equal(table.length, 12);
  for (const [, line, innocent, caught, hours] of table.slice(1)) {
    const d = count({ line: Number(line), intruders: 5, decoy: false });
    assert.deepEqual([d.innocent, d.caught, d.hours], [Number(innocent), Number(caught), Number(hours)]);
  }
});

test("nobody is lost or counted twice, in any state", () => {
  for (const line of LINES) for (const intruders of RARITY) for (const decoy of [false, true]) {
    const d = count({ line, intruders, decoy });
    const all = d.atDecoy + d.rows.reduce((n, r) => n + r.intruders + r.ordinary, 0);
    assert.equal(all, SIGN_INS);
    assert.equal(d.why.reduce((n, w) => n + w.count, 0), d.innocent);
    assert.equal(d.alerts, d.caught + d.innocent);
    assert.ok(!/NaN|undefined/.test(sumHtml({ line, intruders, decoy }, d) + rowsHtml({ line, intruders, decoy }, d)));
  }
});

test("what the text says about the states it sets", () => {
  const at = (text: string) => count(parse(text)!);
  assert.deepEqual([at("5 5").alerts, at("5 5").caught], [74, 5]);
  assert.deepEqual([at("none 5 decoy").alerts, at("none 5 decoy").innocent], [2, 0]);
  assert.deepEqual([at("8 5").alerts, at("8 5").caught], [9, 3]);
  assert.deepEqual([at("8 5 decoy").alerts, at("8 5 decoy").caught], [10, 4]);
  assert.equal(500 - at("5 500").caught, 36);
  assert.deepEqual(["5 1", "5 50", "5 500"].map((t) => Math.round((100 * at(t).innocent) / at(t).alerts)), [99, 59, 12]);
});

test("one mark a sign-in", () => {
  assert.equal(marks(0, "ordinary"), "");
  for (const many of [1, 79, 80, 81, 4550]) {
    const d = [...marks(many, "ordinary").matchAll(/M\.5 [\d.]+h(\d+)\.01/g)].map((m) => Number(m[1]) + 1);
    assert.equal(d.reduce((a, b) => a + b, 0), many);
  }
});

test("reads only states it can draw", () => {
  assert.deepEqual(parse("none 50 decoy"), { line: NONE, intruders: 50, decoy: true });
  assert.equal(parse("1 5"), null);
  assert.equal(parse("5 7"), null);
  assert.deepEqual(TOTALS.length, LINES.length);
  assert.ok(render().includes(`value="${START.intruders}" checked`));
});

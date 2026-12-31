import assert from "node:assert/strict";
import test from "node:test";
import { CASES, RANGE, START, fprFor, outcome, parse, same } from "./model.ts";
import { SLIDERS, fromSlider, linesHtml, often, render, sumHtml, toSlider } from "./render.ts";

const near = (a: number, b: number, within: number) => assert.ok(Math.abs(a - b) <= within, `${a} is not ${b}`);
const of = (id: string) => outcome(CASES.find((c) => c.id === id)!);

test("the published results come out", () => {
  // Axelsson: 66% at a rate of 1 in 100,000 and full recall, about 58% at a recall of 0.7.
  near(of("axelsson").precision, 0.66, 0.007);
  near(outcome(parse("axelsson recall=0.7")!).precision, 0.58, 0.005);
  near(outcome(parse("axelsson fpr=0.001")!).precision, 0.02, 0.0005);
  // Hopper: 309 correct alerts and 3,560 false ones, about 9 a day.
  near(of("hopper-test").precision, 309 / (309 + 3560), 1e-4);
  near(of("hopper-test").false, 9, 0.02);
  near(of("hopper-real").precision, 0.000265, 0.000001);
  // Spear phishing: about 10 alerts a day.
  near(of("mail").false, 10.5, 0.05);
});

test("a line of equal precision has that precision", () => {
  for (const p of [0.001, 0.1, 0.5, 0.9])
    for (const base of [1e-7, 1e-3, 0.1])
      near(outcome({ events: 1e5, base, recall: 0.8, fpr: fprFor(p, base, 0.8) }).precision, p, 1e-9);
});

test("every case is inside the sliders and the drawing is whole", () => {
  for (const c of CASES) {
    for (const { name } of SLIDERS) {
      const v = toSlider(name, c[name]);
      assert.ok(v >= RANGE[name][0] && v <= RANGE[name][1], `${c.id} ${name}`);
      near(fromSlider(name, v) / c[name], 1, 1e-9);
    }
    assert.ok(!/NaN|undefined|Infinity/.test(sumHtml(c) + linesHtml(c.recall)));
  }
  assert.ok(!/NaN|undefined|Infinity/.test(render() + linesHtml(RANGE.recall[0])));
});

test("reads a case with changes, and nothing else", () => {
  assert.ok(same(parse("axelsson")!, START));
  assert.equal(parse("axelsson fpr=0.001")!.fpr, 0.001);
  assert.equal(parse("nobody"), null);
  assert.equal(parse("axelsson fpr=x"), null);
});

test("counts are given in a unit that fits", () => {
  assert.equal(often(10), "10 a day");
  assert.equal(often(0.8), "290 a year");
  assert.equal(often(1 / 730), "1 in 2 years");
});

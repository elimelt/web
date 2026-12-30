import assert from "node:assert/strict";
import { test } from "node:test";
import { OPENING, SHOWN, TIMES, first, fit, parse, read, rows } from "./model.ts";
import { FULL, length, rankings, render } from "./render.ts";

test("the fit is total watch time over unclicked impressions, for every setting", () => {
  for (let clicks = 1; clicks < SHOWN; clicks++) {
    for (const seconds of TIMES) {
      const v = { clicks, seconds };
      const close = (a: number, b: number) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${clicks}x${seconds}: ${a} is not ${b}`);
      const r = read(v, false);
      close(r.output, (clicks * seconds) / (SHOWN - clicks));
      close(r.output, r.average / (1 - r.rate));
      close(read(v, true).output, r.average);
    }
  }
});

test("the log-odds it finds beats its neighbours on weighted cross-entropy", () => {
  const data = rows({ clicks: 3, seconds: 20 }, false);
  const loss = (b: number) => data.reduce((s, r) => s + r.weight * Math.log1p(Math.exp(r.clicked ? -b : b)), 0);
  const b = Math.log(fit(data));
  assert.ok(loss(b) < loss(b + 0.01) && loss(b) < loss(b - 0.01));
});

test("same number as watch_time.py for the text's example", () => {
  assert.equal(read(parse("1x200 3x20").videos[0], false).output.toFixed(3), "10.526");
});

test("what the text says about each state", () => {
  const order = (s: string) => {
    const { videos, second } = parse(s);
    const [a, b] = videos.map((v) => read(v, second));
    return [first(a.rate, b.rate), first(a.average, b.average), first(a.output, b.output), Math.round(a.average), Math.round(b.average), Math.round(a.output), Math.round(b.output)];
  };
  assert.deepEqual(order("1x200 3x20"), [1, 0, 0, 10, 3, 11, 4]);
  assert.deepEqual(order("2x300 14x40"), [1, 0, 1, 30, 28, 33, 93]);
  assert.deepEqual(order("2x300 14x40 second"), [1, 0, 0, 30, 28, 30, 28]);
  assert.throws(() => parse("20x40 1x40"));
});

test("bars share one scale, and only times beyond it are cut", () => {
  assert.equal(length(FULL / 2), 50);
  assert.equal(length(1e6), 100);
  assert.doesNotMatch(rankings(parse("2x300 14x40")), /ym-cut/);
  assert.match(rankings(parse("19x600 1x10")), /ym-cut/);
  assert.match(rankings(OPENING), /pale/);
  assert.doesNotMatch(rankings(parse("2x300 14x40 second")), /pale/);
});

test("the built markup is a finished figure", () => {
  const html = render();
  assert.match(html, /B first/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

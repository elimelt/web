import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AGAIN, Copy, END, LINK, PAGES, RATES, SENT, expected, pause } from "./model.ts";
import { DARK, LIGHT, png } from "./png.ts";
import { OPENING, opening } from "./render.ts";

test("the page-by-page copy follows the closed form", () => {
  for (const rate of RATES) {
    const c = new Copy(rate, 7);
    for (let s = 1; s <= END; s++) {
      c.run(1);
      assert.ok(Math.abs(c.left - expected(rate, s)) < 700, `${rate} at ${s} s: ${c.left} against ${expected(rate, s)}`);
    }
  }
});

test("the count of pages left is the count of pages not up to date", () => {
  const c = new Copy(12000);
  c.run(11.3);
  assert.equal(c.left, c.state.filter((s) => s !== SENT).length);
  assert.ok(c.costly < c.writes);
});

test("stopping sends exactly what was left, at the speed of the link", () => {
  for (const at of [0, 3, 20]) {
    const c = new Copy(12000);
    if (at) c.run(at);
    c.stop();
    const left = c.stoppedAt!;
    const t = c.t;
    while (!c.moved) c.run(0.01);
    assert.ok(Math.abs(c.t - t - pause(left)) < 0.06, String(at));
  }
});

test("at 12,000 writes a second no moment is better than about 2.5 s, at 4,000 any limit can be met", () => {
  const best = (rate: number) => {
    const c = new Copy(rate, 3);
    let min = PAGES;
    while (c.t < END) {
      c.run(0.1);
      min = Math.min(min, c.left);
    }
    return pause(min);
  };
  assert.ok(Math.abs(best(12000) - 2.54) < 0.06, String(best(12000)));
  assert.ok(best(8000) < 0.3);
  assert.equal(best(4000), 0);
  assert.equal((PAGES / LINK - PAGES / 12000).toFixed(2), "2.54");
});

test("skipping and watching end in the same place", () => {
  const a = new Copy(8000);
  const b = new Copy(8000);
  a.run(10);
  for (let i = 0; i < 100; i++) b.run(0.1);
  assert.ok(Math.abs(a.left - b.left) < 700);
  assert.ok(Math.abs(a.t - b.t) < 1e-6);
});

test("the opening picture has all three kinds of page, in the page's colours", () => {
  const c = opening();
  assert.equal(c.t.toFixed(1), OPENING.at.toFixed(1));
  assert.ok(c.state.includes(0) && c.state.includes(SENT) && c.state.includes(AGAIN));
  assert.ok(png(c.state, LIGHT).length < 20000);
  const css = readFileSync(new URL("../../../../../../styles/note.css", import.meta.url), "utf8");
  const [light, dark] = css.split("[data-theme='dark']");
  for (const c of LIGHT) assert.ok(light.includes(c), c);
  for (const c of DARK) assert.ok(dark.includes(c), c);
});

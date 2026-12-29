import assert from "node:assert/strict";
import { test } from "node:test";
import { BOXES, INSIDE, LOADS, START, hang, read } from "./model.ts";
import { milliwatts, render } from "./render.ts";

const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

test("every box reads 9 V minus 3 kΩ times the current, whatever hangs on it", () => {
  for (const load of LOADS)
    for (const b of BOXES) {
      const r = read(b, load);
      near(r.volts, 9 - 3000 * r.amps);
      if (load < Infinity) near(r.amps, 9 / (3000 + load));
    }
});

test("heat inside: worked out by hand, and balanced against the source", () => {
  const mw = (load: number): number[] => BOXES.map((b) => Math.round(read(b, load).inside * 1e7) / 1e4);
  assert.deepEqual(mw(Infinity), [0, 9, 27]);
  assert.deepEqual(mw(6000), [3, 12, 12]);
  assert.deepEqual(mw(0), [27, 36, 0]);
  for (const load of LOADS) {
    const [a, b, c] = BOXES.map((x) => read(x, load));
    const used = (r: typeof a): number => r.inside + r.volts * r.amps;
    near(used(a), 9 * a.amps);
    near(used(b), (12 * (12 - b.volts)) / 4000);
    near(used(c), 0.003 * c.volts);
  }
});

test("the drawings name the parts that are solved", () => {
  const open = render({ ...START, open: true });
  for (const parts of Object.values(INSIDE)) for (const p of parts) assert.ok(open.includes(`>${p.kind === "R" ? `${(p.value as number) / 1000} kΩ` : p.kind === "V" ? `${p.value} V` : "3 mA"}<`), p.id);
  assert.ok(!render().includes("12 kΩ"), "the lids hide what is inside");
  assert.ok(!render().includes("mW"));
});

test("every state draws, and a load is kept once", () => {
  for (const load of LOADS) for (const open of [true, false]) assert.doesNotMatch(render({ ...hang(START, load), open }), /NaN|undefined|Infinity/);
  assert.equal(hang(hang(START, 0), 0).tried.length, 2);
  assert.equal(milliwatts(0.0123), "12.3 mW");
});

test("two figures on a page have sliders of their own", () => {
  const [a, b] = [render(START, "a"), render(START, "b")];
  for (const [html, id] of [[a, "a"], [b, "b"]]) assert.ok(html.includes(`for="tb-load-${id}"`) && html.includes(`id="tb-load-${id}"`));
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { AMP, END, OPEN, RATIO, dram, sram } from "./model.ts";
import { render } from "./render.ts";

test("until the amplifier switches on, sharing neither makes nor loses charge", () => {
  for (let t = 0; t <= AMP; t++) {
    const { cell, line } = dram(t);
    assert.ok(Math.abs(cell + RATIO * line - (1 + RATIO * 0.5)) < 1e-9, `t = ${t}`);
  }
});

test("the cell ends up near the line, then both are driven full", () => {
  const met = dram(AMP);
  assert.ok(met.cell - met.line < 0.001 && met.line < 0.58 && met.line > 0.56);
  assert.ok(dram(END).cell > 0.98 && dram(END).line > 0.99);
  assert.equal(dram(OPEN).line, 0.5);
});

test("the SRAM line keeps falling", () => {
  for (let t = OPEN; t < END; t++) assert.ok(sram(t + 1) < sram(t));
  assert.ok(sram(END) < 0.03);
  assert.doesNotMatch(render(), /NaN|undefined/);
});

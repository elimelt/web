// The drawing is the simulator's output; what the note says about it is checked here.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse, render } from "./render.ts";

const text = readFileSync(new URL("../../../../../../content/hardware/digital-design/verilog-review-experiments/out/moore_mealy.txt", import.meta.url), "utf8");
const waves = parse(text);
const half = (cycle: number, part: 0 | 1) => 2 * (cycle - 1) + part;

test("the waves follow from detect11's definition", () => {
  // w as the edge that ends each cycle reads it
  const read = (cycle: number) => (cycle < 1 ? "0" : waves.w[half(cycle, 1)]);
  for (let cycle = 1; cycle <= 9; cycle++) for (const part of [0, 1] as const) {
    const h = half(cycle, part);
    assert.equal(waves.clk[h], part ? "0" : "1");
    assert.equal(waves.Moore[h] === "1", read(cycle - 1) === "1" && read(cycle - 2) === "1");
    assert.equal(waves.Mealy[h] === "1", read(cycle - 1) === "1" && waves.w[h] === "1");
  }
});

test("Mealy pulses for half of cycle 3 and leads by one cycle", () => {
  assert.equal(waves.Mealy.indexOf("1"), half(3, 0));
  assert.equal(waves.Mealy[half(3, 1)], "0");
  assert.equal(waves.Mealy.indexOf("1", half(4, 0)), half(6, 0));
  assert.equal(waves.Moore.indexOf("1"), half(7, 0));
  assert.ok(render(waves).includes("one cycle ahead"));
});

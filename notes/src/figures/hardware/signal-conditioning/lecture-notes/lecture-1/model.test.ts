import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { TALL, WIDE } from "./cell.ts";
import { render as duty } from "./duty-energy/render.ts";
import { average, CELL, joules, need, RADIO, SENSOR } from "./model.ts";
import { render as year } from "./year-cells/render.ts";

const sums = JSON.parse(readFileSync("content/hardware/signal-conditioning/lecture-notes/lecture-1-experiments/sums.json", "utf8"));
const close = (a: number, b: number, by = 1e-6): void => assert.ok(Math.abs(a / b - 1) < by, `${a} is not ${b}`);
const rects = (svg: string, what: string): Record<string, number>[] =>
  [...svg.matchAll(new RegExp(`<rect ${what} ([^>]*)`, "g"))].map(([, a]) => Object.fromEntries([...a.matchAll(/(x|y|width|height)="([\d.]+)"/g)].map(([, k, v]) => [k, Number(v)])));

test("batteries agree with sums.py", () => {
  for (const [name, watts] of [["10 mW, a year", 10e-3], ["1 mW, a year", 1e-3], ["sensor and radio, a year", average(SENSOR) + average(RADIO)]] as const) {
    const a = need(watts);
    for (const [k, v] of [["Wh", a.wh], ["g", a.grams], ["cm3", a.cm3], ["cells", a.cells]] as const) close(v, sums[name][k]);
  }
});

test("a cell's size on the drawing gives the datasheet's volume within 3%", () => {
  const cm3 = Math.PI * (CELL.mm[0] / 20) ** 2 * (CELL.mm[1] / 10);
  close(CELL.wh / cm3, CELL.whPerCm3, 0.03);
  close(TALL / WIDE, 65.3 / 18.5);
});

test("the areas drawn are the energies", () => {
  const [sensor, radio] = rects(duty(), "data-area").map((r) => r.width * r.height);
  close(sensor / radio, joules(SENSOR) / joules(RADIO), 0.01);
  // The same energies again, by adding up power every 10 ms.
  let mj = 0;
  for (let t = 0; t < 1e4; t++) mj += (0.5 + (t >= 6200 && t < 6300 ? 15 : 0)) * 0.01;
  close(mj / 1e3, joules(SENSOR) + joules(RADIO));
});

test("the cells drawn are the cells needed", () => {
  const filled = (svg: string): number => rects(svg, "data-layer").reduce((s, r) => s + r.height, 0) / (TALL - 3);
  close(filled(year()), sums["10 mW, a year"].cells, 0.01);
  close(filled(duty()), sums["sensor and radio, a year"].cells, 0.01);
  assert.equal((year().match(/data-cell/g) ?? []).length, 8);
  for (const svg of [year(), duty()]) assert.doesNotMatch(svg, /NaN|undefined/);
});

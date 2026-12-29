import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { solve, type Part } from "#lib/schematic.ts";
import { PARTS, render } from "./render.ts";

const dir = "content/hardware/signal-conditioning/lecture-notes/lecture-4-experiments";

test("the drawing has the resistors of bridge.py, and its voltages come out the same", () => {
  const listed = [...readFileSync(`${dir}/bridge.py`, "utf8").matchAll(/\("(\w+)", "(\w+)", (\d+)\)/g)].map((m) => [m[1], m[2], Number(m[3])]);
  assert.deepEqual(PARTS.map(([a, b, ohms]) => [a, b, ohms]), listed);
  const parts: Part[] = PARTS.map(([a, b, value], i) => ({ id: `r${i}`, kind: "R", a, b, value }));
  const s = solve([...parts, { id: "s", kind: "V", a: "in", b: "gnd", value: 12 }], "gnd");
  const python = JSON.parse(readFileSync(`${dir}/nodes.json`, "utf8")).bridge;
  for (const n of ["p", "q"]) assert.ok(Math.abs(s.at(n) - python[n]) < 1e-9);
  assert.ok(Math.abs(s.through("r4") - 0.02) < 1e-12);
  assert.doesNotMatch(render(), /NaN|undefined/);
});

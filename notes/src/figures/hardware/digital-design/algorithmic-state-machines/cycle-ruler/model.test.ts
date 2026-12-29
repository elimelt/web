// The ruler against Icarus Verilog: all 65,025 pairs, by the hash of its output.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CIRCUITS, cycles, parse, schedule } from "./model.ts";
import { render } from "./render.ts";

const recorded = JSON.parse(readFileSync(new URL("../../../../../../content/hardware/digital-design/algorithmic-state-machines-experiments/schedules.json", import.meta.url), "utf8"));

test("every pair takes the simulated number of cycles in all four circuits", () => {
  const lines: string[] = [];
  for (let x = 1; x < 256; x++) for (let y = 1; y < 256; y++) lines.push([x, y, ...CIRCUITS.map((c) => cycles(c.id, x, y))].join(" "));
  assert.equal(createHash("sha256").update(lines.join("\n")).digest("hex"), recorded.sha256);
});

test("12 and 18, square by square", () => {
  assert.deepEqual(CIRCUITS.map((c) => schedule(c.id, 12, 18)), [
    ["load", "", "sub", "", "sub", ""],
    ["load", "sub", "sub", ""],
    ["load", "sub2", ""],
    ["load", "half", "half", "sub", "", "double", ""],
  ]);
});

test("the simple circuit takes the sum of Euclid's quotients plus one", () => {
  for (let x = 1; x < 256; x += 3)
    for (let y = 1; y < 256; y += 2) {
      let [p, q, sum] = [x, y, 0];
      while (q) [p, q, sum] = [q, p % q, sum + Math.floor(p / q)];
      assert.equal(cycles("together", x, y), sum + 1);
    }
});

test("inputs outside 1 to 255 are refused", () => {
  assert.deepEqual(["0", "256", "", "-1", "1.5", "99999999", " 7 "].map(parse), [null, null, null, null, null, null, 7]);
  assert.match(render(12, 18), /7<span class="cr-unit"> cycles/);
  assert.doesNotMatch(render(12, 18), /cr-small/);
  assert.match(render(1, 255), /cr-small/);
});

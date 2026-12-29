// The page may only show what the simulator printed. run.ts makes results.json
// from the page's rows; this checks that neither has changed since.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { rows, same } from "../../../../../../content/hardware/digital-design/verilog-review-experiments/rows.ts";

const at = (p: string) => new URL(`../../../../../../content/hardware/digital-design/${p}`, import.meta.url);
const page = readFileSync(at("verilog-review.mdx"), "utf8");
const results = JSON.parse(readFileSync(at("verilog-review-experiments/results.json"), "utf8")).rows;

test("every value on the page was printed by the simulator", () => {
  const all = rows(page);
  assert.deepEqual(all.map((r) => r.code), results.map((r: { code: string }) => r.code));
  all.forEach((r, i) => assert.ok(same(r.value, results[i]), `${r.code} is shown as ${r.value}`));
});

test("no table with values escapes the check", () => {
  assert.equal(page.match(/<VSheet run/g)?.length, 4);
  assert.ok(rows(page).length > 60);
});

test("the trace of the two machines is the simulator's", () => {
  assert.ok(page.includes(readFileSync(at("verilog-review-experiments/out/moore_mealy.txt"), "utf8").trimEnd()));
});

test("same() knows a wrong width, digit or x", () => {
  const got = { bits: 4, bin: "0100", dec: "4" };
  assert.ok(same("4'd4", got) && same("4'b0100", got) && same("4", got));
  assert.ok(!same("5'd4", got) && !same("4'd5", got) && !same("x", got));
  assert.ok(same("x", { bits: 1, bin: "x", dec: "x" }));
});

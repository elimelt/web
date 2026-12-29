import assert from "node:assert/strict";
import { test } from "node:test";
import { CHOICES, LINES } from "../machine/model.ts";
import { runSum } from "../machine/sum.ts";
import { schematic } from "./schematic.ts";
import { HEALTHY, live, spoiled, whereItBites } from "./view.ts";

test("nothing is spoiled in the healthy machine", () => {
  HEALTHY.cycles.forEach((c, k) => assert.equal(spoiled(c, null, k).size, 0));
});

test("a wire is drawn live exactly when the value on its switch input matters", () => {
  const names = (k: number) => [...live(HEALTHY.cycles[k], null)].sort().join(" ");
  // Step 5 is lw: address from a0 and the immediate, result from memory.
  assert.equal(names(4), "a address b back imm imm-field loaded next pc plus4 plus4-pc rd-field rs1 rs1-field word");
  // Step 8 is the taken bne: both registers compared, target from PC and offset, nothing written.
  assert.equal(names(7), "a alu-pc b imm imm-field next pc pc-a rs1 rs1-compare rs1-field rs2 rs2-compare rs2-field word");
});

test("a jam opens at the step where it does its first harm, and every step can be drawn", () => {
  assert.equal(whereItBites(runSum({ line: "WBSel", at: "ALU" }), 0), 4);
  assert.equal(whereItBites(runSum({ line: "ASel", at: "rs1" }), 0), 7);
  // A write that never happens is harm too: slli is the first to lose its result.
  assert.equal(whereItBites(runSum({ line: "RegWEn", at: 0 }), 0), 2);
  assert.equal(whereItBites(runSum({ line: "BrUn", at: 1 }), 11), 1);
  for (const line of LINES)
    for (const at of CHOICES[line]) {
      const r = runSum({ line, at });
      r.cycles.forEach((c, k) => assert.doesNotMatch(schematic(c, r.jam, k), /undefined|NaN/));
    }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { REGS, SWAP, step, type Machine } from "../swap.ts";
import recorded from "./recorded.json" with { type: "json" };
import { LAST, cpuHtml, sayHtml, stackHtml } from "./render.ts";

test("the figure shows the recording kept with the scripts", () => {
  const file = new URL("../../../../../../../content/systems/operating-systems/concurrency/4-concurrency-and-threads-experiments/switch.json", import.meta.url);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), recorded);
});

test("the emulator takes the recorded switch through the same states", () => {
  const { states, rows } = recorded;
  assert.equal(states.length, SWAP.length + 1);
  const words = new Map<number, number>();
  for (const who of ["a", "b"] as const) rows[who].forEach((at, i) => words.set(at, states[0][who][i]));
  const m: Machine = { rsp: states[0].rsp, regs: { ...states[0].regs }, rip: null, saved: null };
  SWAP.forEach((op, k) => {
    step(op, m, { read: (at) => words.get(at)!, write: (at, w) => void words.set(at, w) }, rows.b[8]);
    const want = states[k + 1];
    assert.equal(m.rsp, want.rsp, op);
    assert.deepEqual(m.regs, want.regs, op);
    for (const who of ["a", "b"] as const) assert.deepEqual(rows[who].map((at) => words.get(at)), want[who], op);
  });
  assert.equal(m.saved, rows.a[8]);
  assert.match(recorded.symbols[String(m.rip) as keyof typeof recorded.symbols], /^yield/);
});

test("every state draws", () => {
  for (let k = 0; k <= LAST; k++) {
    assert.equal((stackHtml("a", k) + stackHtml("b", k)).split("rsp ▸").length, 2, String(k));
    assert.equal(cpuHtml(k).split("ss-b").length - 1, k < 8 ? 0 : Math.min(k - 7, REGS.length + 1), String(k));
    assert.ok(sayHtml(k));
    assert.doesNotMatch(stackHtml("a", k) + stackHtml("b", k) + cpuHtml(k), /undefined/);
  }
});

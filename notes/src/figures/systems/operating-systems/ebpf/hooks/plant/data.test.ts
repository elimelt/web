import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { KERNEL, USER, changed } from "./model.ts";

const recorded = (name: string) =>
  readFileSync(new URL(`../../../../../../../content/systems/operating-systems/ebpf/hooks-experiments/${name}`, import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));

const median = (x: number[]) => x.sort((a, b) => a - b)[(x.length - 1) / 2];

test("the times are the medians of the five recorded runs", () => {
  const runs = recorded("every.jsonl");
  for (const r of USER.rows) {
    const times = runs.filter((x) => x.insn === r.text).map((x) => x.ns);
    assert.equal(times.length, 5);
    assert.equal(r.cost, median(times));
  }
});

test("every wrong sum, in every run, is the address after the nop", () => {
  for (const x of recorded("every.jsonl")) {
    if (x.first === undefined) continue;
    assert.equal(x.first, 4);
    assert.equal(x.detached, 4);
    assert.equal(x.second, x.insn === "nop" ? x.next : 4);
  }
});

test("attaching changes one byte, and only the nop is rewritten later", () => {
  for (const r of USER.rows) {
    const [was, attached, after] = r.states.map((s) => s.bytes);
    assert.deepEqual(changed(was, attached).map(Number).reduce((a, b) => a + b), 1);
    assert.ok(attached.startsWith("cc"));
    assert.equal(after !== attached, r.text === "nop");
  }
});

test("a kernel probe ends as a call, a jump or a breakpoint, in the bytes recorded", () => {
  assert.deepEqual(KERNEL.rows.map((r) => `${r.at} ${r.way} ${r.cost}`), ["0 call 320", "4 call 320", "9 jump 263", "17 jump 263", "19 jump 263", "24 trap 427", "29 trap 617", "31 trap 422"]);
  for (const r of KERNEL.rows.filter((r) => r.way === "jump")) assert.ok(r.states[2].bytes.startsWith("e9") && r.states[1].bytes.startsWith("cc"));
  // The jump is five bytes long, so from +17 it runs over the instruction at +19.
  assert.equal(KERNEL.rows[3].states[0].what, "xor %edx,%edx, then mov $0x1,%esi");
  assert.equal(changed(KERNEL.rows[3].states[0].bytes, KERNEL.rows[3].states[2].bytes).lastIndexOf(true), 4);
});

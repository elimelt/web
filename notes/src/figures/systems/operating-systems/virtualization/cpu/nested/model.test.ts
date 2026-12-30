import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EXITS } from "./model.ts";

const text = readFileSync(new URL("../../../../../../../content/systems/operating-systems/virtualization/cpu-experiments/nested-trace.txt", import.meta.url), "utf8");
const sample = text.slice(text.indexOf("## the trace of"));

test("each traced cpuid takes these exits in this order", () => {
  // The timer's interrupts and the inner kernel's answer to them can fall anywhere, so they are left out.
  const reasons = [...sample.matchAll(/kvm_exit: vcpu 0 reason (\S+) rip 0x(\w+)/g)].filter((m) => !["interrupt", "vintr"].includes(m[1]) && !(m[1] === "msr" && m[2] !== "ffffffff81056825")).map((m) => m[1]);
  const start = reasons.indexOf("cpuid");
  const want = EXITS.map((e) => e.reason);
  let rounds = 0;
  for (let i = start; i + want.length <= reasons.length; i += want.length, rounds++) assert.deepEqual(reasons.slice(i, i + want.length), want);
  assert.ok(rounds >= 2, `${rounds} whole rounds`);
});

test("the lanes join up", () => {
  EXITS.forEach((e, i) => assert.equal(EXITS[(i + 1) % EXITS.length].from, e.then));
});

test("a thousand of them cost about eight thousand exits", () => {
  const part = text.slice(text.indexOf("## 1000 cpuid"), text.indexOf("## 1000 out"));
  const n = (r: string) => Number(new RegExp(`^(\\d+) kvm_exit: ${r}$`, "m").exec(part)![1]);
  assert.equal(Number(/^(\d+) kvm_nested_vmexit: cpuid$/m.exec(part)![1]), 1000);
  for (const r of ["vmrun", "stgi", "clgi", "vmsave"]) assert.ok(n(r) >= 1000 && n(r) < 1130, r);
  assert.ok(n("vmload") >= 2000 && n("vmload") < 2260);
});

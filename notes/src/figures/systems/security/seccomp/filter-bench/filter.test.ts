// The page's assembler against the kernel's bpf_asm, and its interpreter
// against what Linux 6.18 did with 84 filters and 11 calls each.
import assert from "node:assert/strict";
import { test } from "node:test";
import calls from "../../../../../../content/systems/security/seccomp-experiments/calls.json" with { type: "json" };
import verdicts from "../../../../../../content/systems/security/seccomp-experiments/verdicts.json" with { type: "json" };
import { alwaysAllowed, assemble, hex, run, unhex, verdict } from "./filter.ts";
import { FILTERS, trial, type FilterName } from "./model.ts";

const records = Object.values(calls).slice(0, 11).map(unhex);

test("the assembler emits what bpf_asm does", () => {
  for (const v of verdicts) {
    const p = assemble(v.source);
    if (v.kernel[0] === "rejected") assert.match(p.error?.text ?? "", /shifted/, v.name);
    else assert.equal(hex(p.insns), v.hex, v.name);
  }
});

test("the names on the page stand for the numbers the kernel ran", () => {
  for (const name of Object.keys(FILTERS) as FilterName[]) assert.equal(hex(assemble(FILTERS[name]).insns), verdicts.find((v) => v.name === name)?.hex);
});

test("the interpreter agrees with the kernel", () => {
  let compared = 0;
  for (const v of verdicts) {
    if (v.kernel[0] === "rejected") continue;
    const { insns } = assemble(v.source);
    v.kernel.forEach((k, i) => {
      assert.equal(verdict(run(insns, records[i]).answer).split(",")[0], k, `${v.name}, call ${i}`);
      compared++;
    });
  }
  assert.ok(compared > 700);
});

test("a skipped call is one the filter allows whatever its arguments", () => {
  for (const v of verdicts) {
    const p = assemble(v.source);
    if (p.error) continue;
    for (const r of records) {
      if (!alwaysAllowed(p.insns, r)) continue;
      const other = r.slice();
      for (let i = 8; i < 64; i++) other[i] = (i * 37 + 11) & 255;
      for (const x of [r, other]) assert.equal(verdict(run(p.insns, x).answer), "allowed");
    }
  }
});

test("what the text says of each filter", () => {
  const passed = (n: FilterName) => trial(FILTERS[n]).rows.filter((r) => r.ok).map((r) => r.by ?? r.text.split("(")[0]);
  const own = ["read", "write", "fstat", "exit_group"];
  assert.deepEqual(passed("numbers"), [...own, "int 0x80"]);
  assert.deepEqual(passed("arch"), own);
  assert.deepEqual(passed("deny"), [...own, "x32", "socket", "socket"]);
  assert.deepEqual(passed("family"), [...own, "socket"]);
  assert.ok(trial(FILTERS.arch).rows.slice(0, 4).every((r) => r.cost === "skipped"));
  assert.equal(trial(FILTERS.family).rows[7].cost, "11");
  assert.match(trial(FILTERS.deny).rows[9].text, /1L << 32/);
});

test("mistakes are named", () => {
  const err = (s: string) => assemble(s).error?.text ?? "";
  assert.match(err(""), /empty/);
  assert.match(err("ld path\nret ALLOW"), /only nr, arch/);
  assert.match(err("ld [64]\nret ALLOW"), /byte 63/);
  assert.match(err("a: ld nr\njeq 1, a\nret ALLOW"), /forward/);
  assert.match(err("ld nr"), /ret/);
  assert.match(err("ld nr\njeq nosuch, x\nx: ret ALLOW"), /unknown name/);
  assert.match(err("jeq 0x100000000, x\nx: ret ALLOW"), /32 bits/);
  assert.match(err("ret ALLOW\n".repeat(5000)), /4,096/);
});

test("an answer with an unknown action kills, as the kernel's default does", () => {
  for (const a of [0xffff0000, 0x00010000, 0x80000000, 0]) assert.equal(verdict(a), "killed");
  assert.equal(verdict(0x7fff1234), "allowed");
});

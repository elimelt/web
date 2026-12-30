// The machine against two references: Unicorn's record of the whole program and
// of 518 random instructions (unicorn.json, by make_fixture.py), and a second
// machine in Python for every jammed run of sum (jammed.json, by jammed.py).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CHOICES, LINES, type Jam, type Line, readWord, s32, step, write } from "./model.ts";
import { ASM, DATA, WORDS, boot, runSum } from "./sum.ts";

const dir = "../../../../../../content/hardware/computer-architecture/isa-datapath-control-experiments/figure/";
const load = (f: string) => JSON.parse(readFileSync(new URL(dir + f, import.meta.url), "utf8"));
const fx = load("unicorn.json");
const jammed = load("jammed.json");

test("the program is the ELF's, and its assembly is llvm-mc's", () => {
  assert.deepEqual(WORDS, fx.program.text.words);
  for (const [at, text] of Object.entries(ASM)) {
    const asm = fx.program.text.asm[(Number(at) - 0x1000) / 4].replace("zero, a1, 28", "zero, a1, done").replace("a0, a1, -12", "a0, a1, loop");
    assert.equal(text, asm);
  }
});

test("36 instructions of the whole program match Unicorn after every one", () => {
  const m = boot(0x1000);
  assert.equal(fx.program.steps.length, 36);
  for (const s of fx.program.steps) {
    assert.ok(!("stop" in step(m)));
    assert.equal(m.pc, s.pc);
    assert.deepEqual(m.regs, s.regs);
    assert.deepEqual(s.data.map((_: number, i: number) => readWord(m, DATA + 4 * i)), s.data);
  }
});

test("518 random instructions match Unicorn", () => {
  const M = 0xffffffffn;
  assert.equal(new Set(fx.cases.map((c: { op: string }) => c.op)).size, 37);
  fx.cases.forEach((c: { asm: string; pc: number; word: number; set: object; next: number; changed: object; mem?: { addr: number; before: number[]; after: number[] } }, k: number) => {
    const regs = Array.from({ length: 32 }, (_, i) => (i ? Number((BigInt(i) * 0x9e3779b1n + BigInt(k) * 0x85ebca6bn) & M) : 0));
    for (const [i, v] of Object.entries(c.set)) regs[Number(i)] = v;
    const m = { pc: c.pc, regs: regs.slice(), mem: new Map<number, number>() };
    write(m, c.pc, c.word, 4);
    c.mem?.before.forEach((b, i) => m.mem.set(c.mem!.addr + i, b));
    assert.ok(!("stop" in step(m)), c.asm);
    assert.equal(m.pc, c.next, c.asm);
    assert.deepEqual(Object.fromEntries(m.regs.map((v, i) => [i, v]).filter(([i, v]) => v !== regs[i])), c.changed, c.asm);
    if (c.mem) assert.deepEqual([0, 1, 2, 3].map((i) => m.mem.get(c.mem!.addr + i)), c.mem.after, c.asm);
  });
});

test("every jammed run ends as it does in the Python machine", () => {
  assert.equal(jammed.length, 1 + LINES.reduce((n, l) => n + CHOICES[l].length, 0));
  for (const j of jammed) {
    const [line, at] = (Object.entries(j.jam)[0] ?? []) as [Line, string | number];
    const jam: Jam = line ? { line, at } : null;
    const r = runSum(jam);
    const name = JSON.stringify(j.jam);
    assert.equal(r.end, j.end, name);
    assert.equal(r.n, j.n, name);
    if (j.at !== null) assert.equal(r.at, j.at, name);
    assert.deepEqual(r.last.map(s32), j.regs, name);
    assert.deepEqual(r.cycles.map((c) => c.pc), j.path.slice(0, 24), name);
    assert.deepEqual([0, 1, 2, 3].map((i) => s32(readWord({ mem: r.mem } as never, DATA + 4 * i))), j.array, name);
  }
});

test("what the text says of jammed runs", () => {
  const a0 = (jam: Jam) => s32(runSum(jam).last[10]);
  assert.equal(a0(null), 7);
  assert.equal(runSum().n, 22);
  assert.equal(a0({ line: "WBSel", at: "ALU" }), 8192 + 8196 + 8200 + 8204);
  const high = runSum({ line: "RegWEn", at: 1 });
  assert.equal(high.last[10], 7);
  // s5 and t3 receive the addresses of loop and done.
  assert.deepEqual([high.last[21], high.last[28]], [0x101c, 0x102c]);
  assert.deepEqual(high.last.map((v, i) => (v !== runSum().last[i] ? i : -1)).filter((i) => i >= 0), [21, 28]);
  for (const at of [0, 1]) assert.deepEqual(runSum({ line: "BrUn", at }).last, runSum().last);
});

test("the printed listing is the program", () => {
  const code = readFileSync(new URL(dir + "sum.s", import.meta.url), "utf8").trimEnd().split("\n");
  assert.deepEqual(code.map((l) => l.replace(/^\w+:/, "").replace(/#.*/, "").trim().replace(/\s+/g, " ")), Object.values(ASM));
});

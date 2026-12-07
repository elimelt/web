// Checks the single-cycle RV32I datapath figure against independent
// references recorded in rv-datapath.fixture.json by make_fixture.py (beside
// the note): the Unicorn emulator (QEMU's RISC-V core) for execution, the
// linked ELF for the program words, and llvm-mc for disassembly. The control
// signals are checked against the spec's semantics by recomputing each
// instruction's result from the signals alone. Label layout is checked at the
// desktop and phone font sizes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(readFileSync(path.join(here, "rv-datapath.fixture.json"), "utf8"));
const m = await load("components/rv-datapath/model.ts");
const r = await load("components/rv-datapath/render.ts");

const M32 = 0xffffffff;
const initReg = (k, i) => (i === 0 ? 0 : Number((BigInt(i) * 0x9e3779b1n + BigInt(k) * 0x85ebca6bn) & 0xffffffffn));

test("the figure's program is the linked ELF's, and its disassembly matches llvm-mc", () => {
  assert.deepEqual(m.PROGRAM.text.words, fx.program.text.words);
  assert.equal(m.PROGRAM.text.base, fx.program.text.base);
  assert.deepEqual(m.PROGRAM.data.words, fx.program.data.words);
  fx.program.text.words.forEach((w, i) => assert.equal(m.disasm(m.decode(w)), fx.program.text.asm[i]));
});

test("every cycle of the program matches Unicorn: PC, all registers, data and stack", () => {
  const t = m.trace();
  assert.equal(t.cycles.length, fx.program.steps.length + 1);
  assert.equal(t.cycles.at(-1).d.op, "ebreak");
  fx.program.steps.forEach((s, k) => {
    assert.equal(t.cycles[k].nextPc, s.pc, `cycle ${k} next PC`);
    assert.deepEqual(t.after[k].regs, s.regs, `cycle ${k} registers`);
    assert.deepEqual(t.after[k].data, s.data, `cycle ${k} data`);
    assert.deepEqual(t.after[k].stack, s.stack, `cycle ${k} stack`);
  });
  // sum(a, 4) = 3 - 1 + 4 + 1 is stored to total.
  assert.equal(t.after.at(-1).data[4], 7);
});

test("random instructions of every RV32I opcode match Unicorn and llvm-mc", () => {
  assert.ok(fx.cases.length >= 500);
  const ops = new Set(fx.cases.map((c) => c.op));
  assert.equal(ops.size, 37);
  fx.cases.forEach((c, k) => {
    const d = m.decode(c.word);
    assert.equal(d.op, c.op, `case ${k}`);
    assert.equal(m.disasm(d), c.asm, `case ${k}`);
    const regs = Array.from({ length: 32 }, (_, i) => initReg(k, i));
    for (const [i, v] of Object.entries(c.set)) regs[Number(i)] = v;
    const mach = { pc: c.pc, regs: regs.slice(), mem: new Map() };
    m.writeBytes(mach, c.pc, c.word, 4);
    if (c.mem) c.mem.before.forEach((b, i) => mach.mem.set(c.mem.addr + i, b));
    const cyc = m.step(mach);
    assert.equal(mach.pc, c.next, `case ${k} ${c.asm}: next PC`);
    const changed = {};
    mach.regs.forEach((v, i) => {
      if (v !== regs[i]) changed[i] = v;
    });
    assert.deepEqual(changed, c.changed, `case ${k} ${c.asm}: registers`);
    if (c.mem) assert.deepEqual([0, 1, 2, 3].map((i) => mach.mem.get(c.mem.addr + i)), c.mem.after, `case ${k} ${c.asm}: memory`);
    assert.equal(cyc.halt, false);
  });
});

test("control signals alone reproduce each result", () => {
  // Recompute the write-back value and next PC from the signals, the
  // operands and the immediate: a check that the signals are consistent with
  // what the cycle did, independent of step()'s own bookkeeping.
  fx.cases.forEach((c, k) => {
    const d = m.decode(c.word);
    const regs = Array.from({ length: 32 }, (_, i) => initReg(k, i));
    for (const [i, v] of Object.entries(c.set)) regs[Number(i)] = v;
    const mach = { pc: c.pc, regs: regs.slice(), mem: new Map() };
    m.writeBytes(mach, c.pc, c.word, 4);
    if (c.mem) c.mem.before.forEach((b, i) => mach.mem.set(c.mem.addr + i, b));
    const cyc = m.step(mach);
    const s = cyc.ctrl;
    const a = s.ASel === "PC" ? c.pc : s.ASel === "rs1" ? regs[d.rs1] : 0;
    const b = s.BSel === "rs2" ? regs[d.rs2] : d.imm >>> 0;
    assert.equal(m.alu(s.ALUSel, a, b), cyc.alu, `case ${k}`);
    const target = s.PCSel === "ALU" ? (c.op === "jalr" ? cyc.alu & ~1 : cyc.alu) >>> 0 : (c.pc + 4) >>> 0;
    assert.equal(target, c.next, `case ${k} ${c.asm}: PCSel`);
    const rd = c.changed[String(d.rd)];
    if (s.RegWEn && d.rd !== 0 && rd !== undefined) {
      if (s.WBSel === "ALU") assert.equal(cyc.alu, rd, `case ${k}`);
      if (s.WBSel === "PC+4") assert.equal((c.pc + 4) >>> 0, rd, `case ${k}`);
    }
    assert.equal(s.RegWEn === 1, d.writesRd, `case ${k}`);
    assert.equal(s.MemRW === "write", c.op.startsWith("s") && d.fmt === "S", `case ${k}`);
    if (d.fmt !== "R") assert.equal(s.ImmSel, d.fmt, `case ${k}`);
  });
});

test("immediates: the B and J encodings round-trip, and the decoder takes bit 31 as the sign", () => {
  for (let off = -4096; off < 4096; off += 2) {
    const w = (((off >> 12) & 1) << 31) | (((off >> 5) & 0x3f) << 25) | (((off >> 1) & 0xf) << 8) | (((off >> 11) & 1) << 7) | 0x63;
    assert.equal(m.immediate(w, "B"), off);
    assert.equal(m.immediate(w, "B") < 0, w < 0);
  }
  for (let off = -(1 << 20); off < 1 << 20; off += 2 * 997) {
    const w = (((off >> 20) & 1) << 31) | (((off >> 1) & 0x3ff) << 21) | (((off >> 11) & 1) << 20) | (((off >> 12) & 0xff) << 12) | 0x6f;
    assert.equal(m.immediate(w, "J"), off);
  }
  // The note's worked encodings.
  assert.equal(m.disasm(m.decode(0x007302b3)), "add t0, t1, t2");
  assert.equal(m.disasm(m.decode(0xfff30293)), "addi t0, t1, -1");
  assert.equal(m.disasm(m.decode(0xfe628ce3)), "beq t0, t1, -8");
});

test("render: finished, disabled figure; every start step renders; labels fit at both widths", () => {
  const t = m.trace();
  for (let k = 0; k < t.cycles.length; k++) {
    const html = r.render({ start: String(k) });
    assert.match(html, /<figure class="rvd"/);
    assert.match(html, /disabled/);
    assert.doesNotMatch(html, /undefined|NaN/);
  }
  assert.equal(r.startIndex("lw", t), 7 + 5);
  assert.equal(r.startIndex("bogus", t), r.startIndex(undefined, t));
  const svg = r.datapathSvg(t.cycles[r.startIndex("lw", t)]);
  const vb = viewBox(svg);
  for (const [sizes, hidden] of [
    [r.FONT.desktop, ["rvd-mob"]],
    [r.FONT.phone, ["rvd-dt", "rvd-port"]],
  ]) {
    const boxes = texts(svg, sizes, hidden);
    assert.ok(boxes.length >= 9);
    assert.deepEqual(overflow(boxes, vb), []);
    assert.deepEqual(overlaps(boxes, 1), []);
    // Each unit label sits inside its unit's box.
    for (const [label, box] of Object.entries(r.UNIT_BOXES)) {
      for (const bx of boxes.filter((b) => b.label === label)) {
        assert.ok(bx.x1 >= box.x && bx.x2 <= box.x + box.w && bx.y1 >= box.y && bx.y2 <= box.y + box.h, `${label} at ${bx.size}`);
      }
    }
  }
});

test("active paths follow the control signals", () => {
  const t = m.trace();
  const byOp = (op) => t.cycles.find((c) => c.d.op === op);
  const act = (c) => new Set(r.activeWires(c));
  const lw = act(byOp("lw"));
  for (const w of ["rs1-a", "imm-b", "alu-addr", "mem-wb", "wb-rf", "pc4-pc"]) assert.ok(lw.has(w), w);
  for (const w of ["rs2-b", "pc-a", "alu-wb", "alu-pc", "rs2-wdata"]) assert.ok(!lw.has(w), w);
  const sw = act(byOp("sw"));
  assert.ok(sw.has("rs2-wdata") && sw.has("alu-addr") && !sw.has("wb-rf"));
  const jal = act(byOp("jal"));
  assert.ok(jal.has("pc-a") && jal.has("alu-pc") && jal.has("pc4-wb") && !jal.has("pc4-pc"));
  const bne = t.cycles.filter((c) => c.d.op === "bne");
  assert.equal(bne.length, 4);
  assert.deepEqual(bne.map((c) => c.ctrl.PCSel), ["ALU", "ALU", "ALU", "PC+4"]);
  assert.ok(act(bne[0]).has("cmp-ctrl") && act(bne[0]).has("alu-pc") && act(bne[3]).has("pc4-pc"));
});

// Markup for the single-cycle RV32I datapath. The build renders the cycle
// named by the `start` prop; the client redraws the same parts from these
// functions as the reader steps through the program.

import { esc } from "../../shared/format";
import { ABI, decode, disasm, OPCODE_NAME, PROGRAM, SIGNALS, trace, type Cycle, type Decoded, type Trace } from "./model";

export const VIEW_W = 572;
export const VIEW_H = 300;

/** Font sizes (viewBox units) the stylesheet gives each text class, for the layout test. */
export const FONT = {
  desktop: { "rvd-lbl": 13, "rvd-port": 9 },
  phone: { "rvd-lbl": 18 },
};

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The rectangular units; the label test checks each label inside its box. */
export const UNIT_BOXES: Record<string, Box> = {
  PC: { x: 38, y: 132, w: 36, h: 32 },
  "+4": { x: 96, y: 28, w: 40, h: 28 },
  IMEM: { x: 100, y: 112, w: 62, h: 72 },
  Control: { x: 196, y: 22, w: 92, h: 28 },
  Registers: { x: 196, y: 104, w: 84, h: 112 },
  Regs: { x: 196, y: 104, w: 84, h: 112 },
  "Imm Gen": { x: 196, y: 232, w: 84, h: 28 },
  Imm: { x: 196, y: 232, w: 84, h: 28 },
  "Branch cmp": { x: 316, y: 54, w: 82, h: 30 },
  Cmp: { x: 316, y: 54, w: 82, h: 30 },
  ALU: { x: 360, y: 120, w: 50, h: 100 },
  DMEM: { x: 432, y: 104, w: 70, h: 112 },
};

const MUX = { pc: { x: 14, y: 118, w: 14, h: 60 }, a: { x: 330, y: 116, w: 14, h: 44 }, b: { x: 330, y: 170, w: 14, h: 46 }, wb: { x: 530, y: 140, w: 14, h: 74 } };

type Pt = [number, number];

/** Every wire, as a polyline ending at the unit it drives. */
export const WIRES: Record<string, Pt[]> = {
  "pcmux-pc": [[28, 148], [38, 148]],
  "pc-imem": [[74, 148], [100, 148]],
  "pc-add4": [[84, 148], [84, 42], [96, 42]],
  "pc-a": [[84, 148], [84, 96], [320, 96], [320, 150], [330, 150]],
  "pc4-pc": [[136, 42], [146, 42], [146, 12], [6, 12], [6, 132], [14, 132]],
  "pc4-wb": [[146, 12], [520, 12], [520, 152], [530, 152]],
  "inst-ctrl": [[162, 148], [180, 148], [180, 36], [196, 36]],
  "inst-rs1": [[180, 130], [196, 130]],
  "inst-rs2": [[180, 154], [196, 154]],
  "inst-rd": [[180, 178], [196, 178]],
  "inst-bus": [[180, 148], [180, 246]],
  "inst-imm": [[180, 246], [196, 246]],
  "rs1-a": [[280, 128], [330, 128]],
  "rs2-b": [[280, 182], [330, 182]],
  "rs1-cmp": [[280, 128], [296, 128], [296, 64], [316, 64]],
  "rs2-cmp": [[280, 182], [304, 182], [304, 76], [316, 76]],
  "rs2-wdata": [[280, 182], [288, 182], [288, 226], [424, 226], [424, 196], [432, 196]],
  "imm-b": [[280, 246], [318, 246], [318, 206], [330, 206]],
  "cmp-ctrl": [[357, 54], [357, 36], [288, 36]],
  "a-alu": [[344, 138], [360, 138]],
  "b-alu": [[344, 194], [360, 194]],
  "alu-addr": [[410, 170], [414, 170], [414, 132], [432, 132]],
  "alu-wb": [[410, 170], [414, 170], [414, 236], [524, 236], [524, 200], [530, 200]],
  "alu-pc": [[410, 170], [414, 170], [414, 292], [6, 292], [6, 164], [14, 164]],
  "mem-wb": [[502, 176], [530, 176]],
  "wb-rf": [[544, 177], [556, 177], [556, 280], [188, 280], [188, 202], [196, 202]],
};

const isBranch = (d: Decoded) => d.fmt === "B";
const isLoad = (d: Decoded) => d.opcode === 0x03;
const isStore = (d: Decoded) => d.opcode === 0x23;

/** The wires that carry a value the cycle uses, from the control signals. */
export function activeWires(c: Cycle): string[] {
  const { d, ctrl: s } = c;
  const on: string[] = ["pcmux-pc", "pc-imem", "pc-add4", "inst-ctrl", "inst-bus"];
  if (c.halt) return on;
  if (d.usesRs1) on.push("inst-rs1");
  if (d.usesRs2) on.push("inst-rs2");
  if (d.writesRd) on.push("inst-rd");
  if (s.ImmSel !== "*") on.push("inst-imm", "imm-b");
  if (s.ASel === "rs1") on.push("rs1-a");
  if (s.ASel === "PC") on.push("pc-a");
  if (s.BSel === "rs2") on.push("rs2-b");
  if (isBranch(d)) on.push("rs1-cmp", "rs2-cmp", "cmp-ctrl");
  if (isStore(d)) on.push("rs2-wdata");
  if (s.ASel !== "*") on.push("a-alu");
  on.push("b-alu");
  if (isLoad(d) || isStore(d)) on.push("alu-addr");
  on.push(s.PCSel === "ALU" ? "alu-pc" : "pc4-pc");
  if (s.RegWEn) {
    on.push("wb-rf");
    on.push(s.WBSel === "ALU" ? "alu-wb" : s.WBSel === "Mem" ? "mem-wb" : "pc4-wb");
  }
  return [...new Set(on)];
}

const pts = (p: Pt[]) => p.map(([x, y]) => `${x},${y}`).join(" ");

function arrow(p: Pt[]): string {
  const [x1, y1] = p[p.length - 2];
  const [x2, y2] = p[p.length - 1];
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const s = 5;
  const a: Pt = [x2 - ux * s - uy * s * 0.6, y2 - uy * s + ux * s * 0.6];
  const b: Pt = [x2 - ux * s + uy * s * 0.6, y2 - uy * s - ux * s * 0.6];
  return pts([[x2, y2], a, b]);
}

function mux(key: keyof typeof MUX, selY: number | null): string {
  const { x, y, w, h } = MUX[key];
  const shape = `<polygon class="rvd-mux" points="${pts([[x, y], [x + w, y + 8], [x + w, y + h - 8], [x, y + h]])}"/>`;
  const outY = y + h / 2;
  const sel = selY === null ? "" : `<polyline class="rvd-sel" points="${pts([[x + 2, selY], [x + w - 2, outY]])}"/>`;
  return shape + sel;
}

function unit(label: string, box: Box, cls = "", phone?: string, y?: number): string {
  const cx = box.x + box.w / 2;
  const cy = y ?? box.y + box.h / 2 + 5;
  const text = phone
    ? `<text class="rvd-lbl rvd-dt" x="${cx}" y="${cy}" text-anchor="middle">${esc(label)}</text><text class="rvd-lbl rvd-mob" x="${cx}" y="${cy}" text-anchor="middle">${esc(phone)}</text>`
    : `<text class="rvd-lbl" x="${cx}" y="${cy}" text-anchor="middle">${esc(label)}</text>`;
  return `<rect class="rvd-unit${cls}" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="3"/>${text}`;
}

const port = (x: number, y: number, t: string, anchor = "start") => `<text class="rvd-port" x="${x}" y="${y}" text-anchor="${anchor}">${t}</text>`;

/** The datapath for one cycle: active wires, mux selections, and the state elements written at the clock edge. */
export function datapathSvg(c: Cycle): string {
  const on = new Set(activeWires(c));
  const s = c.ctrl;
  const wires = Object.entries(WIRES)
    .sort(([a], [b]) => Number(on.has(a)) - Number(on.has(b)))
    .map(([k, p]) => {
      const cls = on.has(k) ? "rvd-w rvd-on" : "rvd-w";
      const head = k === "inst-bus" ? "" : `<polygon class="rvd-head" points="${arrow(p)}"/>`;
      return `<g class="${cls}" data-w="${k}"><polyline points="${pts(p)}"/>${head}</g>`;
    })
    .join("");
  const rfWrite = !c.halt && s.RegWEn === 1 && c.d.rd !== 0 ? " rvd-wr" : "";
  const memWrite = !c.halt && s.MemRW === "write" ? " rvd-wr" : "";
  const aluBox = UNIT_BOXES.ALU;
  const ax = aluBox.x;
  const alu = `<polygon class="rvd-unit" points="${pts([[ax, 120], [ax + 50, 148], [ax + 50, 192], [ax, 220], [ax, 182], [ax + 10, 170], [ax, 158]])}"/><text class="rvd-lbl" x="${ax + 30}" y="175" text-anchor="middle">ALU</text>`;
  return [
    `<svg class="rvd-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="Single-cycle datapath executing ${esc(c.d.op)}">`,
    wires,
    unit("PC", UNIT_BOXES.PC, c.halt ? "" : " rvd-wr"),
    unit("+4", UNIT_BOXES["+4"]),
    unit("IMEM", UNIT_BOXES.IMEM),
    unit("Control", UNIT_BOXES.Control),
    unit("Registers", UNIT_BOXES.Registers, rfWrite, "Regs", 121),
    port(200, 133, "rs1"),
    port(200, 157, "rs2"),
    port(200, 181, "rd"),
    port(200, 205, "wd"),
    unit("Imm Gen", UNIT_BOXES["Imm Gen"], "", "Imm"),
    unit("Branch cmp", UNIT_BOXES["Branch cmp"], "", "Cmp"),
    alu,
    unit("DMEM", UNIT_BOXES.DMEM, memWrite),
    port(436, 135, "addr"),
    port(436, 199, "wd"),
    mux("pc", c.halt ? null : s.PCSel === "ALU" ? 164 : 132),
    mux("a", c.halt || s.ASel === "*" ? null : s.ASel === "PC" ? 150 : 128),
    mux("b", c.halt ? null : s.BSel === "rs2" ? 182 : 206),
    mux("wb", c.halt || !s.RegWEn ? null : s.WBSel === "PC+4" ? 152 : s.WBSel === "Mem" ? 176 : 200),
    `</svg>`,
  ].join("");
}

// ---- Number formatting -------------------------------------------------

const hex = (v: number, digits = 8) => `0x${(v >>> 0).toString(16).padStart(digits, "0")}`;
/** Small values as signed decimals, addresses and large values in hex. */
export function val(v: number): string {
  const s = v | 0;
  return Math.abs(s) < 4096 ? String(s).replace("-", "−") : hex(v);
}

// ---- Listing, decode strip, signals, values, state -----------------------

export function listing(t: Trace, k: number): string {
  const pc = t.cycles[k].pc;
  const rows: string[] = [];
  PROGRAM.text.words.forEach((w, i) => {
    const addr = PROGRAM.text.base + 4 * i;
    const lab = PROGRAM.labels[addr];
    if (lab) rows.push(`<div class="rvd-lab">${esc(lab)}:</div>`);
    rows.push(`<div class="rvd-row${addr === pc ? " rvd-cur" : ""}"><span class="rvd-addr">${addr.toString(16)}</span><code>${esc(disasm(decode(w)))}</code></div>`);
  });
  return rows.join("");
}

interface Field {
  hi: number;
  lo: number;
  name: string;
  short: string;
  value: string;
}

const reg = (i: number) => ABI[i];
/** " + 8" or " − 12": an offset added to a base, with a true minus sign. */
const plus = (imm: number) => (imm < 0 ? ` − ${-imm}` : ` + ${imm}`);

export function fields(d: Decoded): Field[] {
  const op: Field = { hi: 6, lo: 0, name: "opcode", short: "op", value: OPCODE_NAME[d.opcode] ?? "?" };
  const rd: Field = { hi: 11, lo: 7, name: "rd", short: "rd", value: reg(d.rd) };
  const f3: Field = { hi: 14, lo: 12, name: "funct3", short: "f3", value: String(d.funct3) };
  const rs1: Field = { hi: 19, lo: 15, name: "rs1", short: "rs1", value: reg(d.rs1) };
  const rs2: Field = { hi: 24, lo: 20, name: "rs2", short: "rs2", value: reg(d.rs2) };
  const imm = (hi: number, lo: number, name: string): Field => ({ hi, lo, name, short: "imm", value: "" });
  switch (d.fmt) {
    case "R":
      return [{ hi: 31, lo: 25, name: "funct7", short: "f7", value: String(d.funct7) }, rs2, rs1, f3, rd, op];
    case "S":
      return [imm(31, 25, "imm[11:5]"), rs2, rs1, f3, imm(11, 7, "imm[4:0]"), op];
    case "B":
      return [imm(31, 25, "imm[12|10:5]"), rs2, rs1, f3, imm(11, 7, "imm[4:1|11]"), op];
    case "U":
      return [imm(31, 12, "imm[31:12]"), rd, op];
    case "J":
      return [imm(31, 12, "imm[20|10:1|11|19:12]"), rd, op];
    default:
      return [imm(31, 20, "imm[11:0]"), rs1, f3, rd, op];
  }
}

export function decodeStrip(c: Cycle): string {
  const d = c.d;
  const cells = fields(d)
    .map((f) => {
      const n = f.hi - f.lo + 1;
      const b = ((d.word >>> f.lo) & (n === 32 ? 0xffffffff : (1 << n) - 1)).toString(2).padStart(n, "0");
      const cls = f.short === "imm" ? " rvd-f-imm" : f.short === "op" || f.short === "f3" || f.short === "f7" ? " rvd-f-op" : " rvd-f-reg";
      return `<span class="rvd-f${cls}" style="grid-column: span ${n}"><span class="rvd-fn"><span class="rvd-long">${esc(f.name)}</span><span class="rvd-short">${esc(f.short)}</span></span><span class="rvd-bits">${b}</span><span class="rvd-fv">${esc(f.value) || "&nbsp;"}</span></span>`;
    })
    .join("");
  const imm = d.fmt === "R" || c.halt ? "" : `, imm = ${val(d.imm)}`;
  return `<div class="rvd-strip" role="img" aria-label="Instruction fields">${cells}</div><p class="rvd-asm"><code>${hex(d.word)}</code> is <code>${esc(disasm(d))}</code> (${d.fmt === "R" ? "R" : c.halt ? "I" : d.fmt}-type${imm})</p>`;
}

export function signals(c: Cycle): string {
  if (c.halt) return `<span class="rvd-chip">${esc(c.d.op)}: stop</span>`;
  return SIGNALS.map((k) => {
    const v = String(c.ctrl[k]);
    return `<span class="rvd-chip${v === "*" ? " rvd-dc" : ""}"><b>${k}</b> ${esc(v)}</span>`;
  }).join("");
}

export function values(c: Cycle): string {
  if (c.halt) return `<span class="rvd-chip"><b>PC</b> ${hex(c.pc)}</span>`;
  const d = c.d;
  const chips: [string, string][] = [["PC", hex(c.pc)]];
  if (d.usesRs1) chips.push([`R[${reg(d.rs1)}]`, val(c.rs1v)]);
  if (d.usesRs2) chips.push([`R[${reg(d.rs2)}]`, val(c.rs2v)]);
  chips.push(["ALU", val(c.alu)]);
  if (c.memWord !== undefined) chips.push(["DMEM out", val(c.memWord)]);
  if (c.store) chips.push([`DMEM[${hex(c.store.addr, 4)}] ←`, val(c.store.value)]);
  if (c.ctrl.RegWEn) chips.push([`${reg(d.rd)} ←`, d.rd === 0 ? `${val(c.wb ?? 0)} (discarded)` : val(c.wb ?? 0)]);
  chips.push(["next PC", hex(c.nextPc)]);
  return chips.map(([k, v]) => `<span class="rvd-chip"><b>${esc(k)}</b> ${esc(v)}</span>`).join("");
}

const SHOWN = [1, 2, 10, 11, 12, 13];

export function state(t: Trace, k: number): string {
  const after = t.after[k];
  const before = t.before[k];
  const regs = SHOWN.map((i) => `<span class="rvd-chip${after.regs[i] !== before.regs[i] ? " rvd-changed" : ""}"><b>${reg(i)}</b> ${val(after.regs[i])}</span>`).join("");
  const names = ["a[0]", "a[1]", "a[2]", "a[3]", "total"];
  const data = after.data.map((v, i) => `<span class="rvd-chip${v !== before.data[i] ? " rvd-changed" : ""}"><b>${names[i]}</b> ${val(v)}</span>`).join("");
  const slot = `<span class="rvd-chip${after.stack[3] !== before.stack[3] ? " rvd-changed" : ""}"><b>[sp+12]</b> ${val(after.stack[3])}</span>`;
  return `<div class="rvd-panel"><p class="rvd-ph">Registers after the clock edge</p><div class="rvd-chips">${regs}</div></div><div class="rvd-panel"><p class="rvd-ph">Data memory (0x2000) and the saved ra (0x2ffc)</p><div class="rvd-chips">${data}${slot}</div></div>`;
}

export function status(c: Cycle): string {
  const d = c.d;
  const r1 = `R[${reg(d.rs1)}]`;
  const op = `<code>${esc(d.op)}</code>`;
  if (c.halt) return `${op} ends the program. The model stops here; a real core would raise a breakpoint exception and trap.`;
  if (isLoad(d))
    return `${op}: the ALU adds ${r1} = ${val(c.rs1v)} and the offset ${val(d.imm)} to form the address ${hex(c.alu, 4)}. DMEM returns ${val(c.wb ?? 0)}, which the write-back mux sends to ${reg(d.rd)}. A load passes through IMEM, the register file, the ALU and DMEM in series, the longest path in the datapath.`;
  if (isStore(d))
    return `${op}: the address is ${r1}${plus(d.imm)} = ${hex(c.alu, 4)}, and R[${reg(d.rs2)}] = ${val(c.rs2v)} is written there at the clock edge. RegWEn is 0, so the write-back mux output is ignored.`;
  if (isBranch(d)) {
    const taken = c.ctrl.PCSel === "ALU";
    return `${op}: the comparator sees ${r1} = ${val(c.rs1v)} and R[${reg(d.rs2)}] = ${val(c.rs2v)}, so the branch is ${taken ? "taken" : "not taken"}. The ALU computes the target PC${plus(d.imm)} = ${hex(c.alu, 4)}; PCSel ${taken ? "selects it" : `selects PC + 4 = ${hex(c.nextPc, 4)} instead`}.`;
  }
  if (d.op === "jal")
    return `${op}: the ALU computes the target PC${plus(d.imm)} = ${hex(c.alu, 4)}, and PC + 4 = ${hex(c.pc + 4, 4)} is written to ${reg(d.rd)} as the return address.`;
  if (d.op === "jalr")
    return `${op}: the target is ${r1}${plus(d.imm)} = ${hex(c.nextPc, 4)} with bit 0 cleared. ${d.rd === 0 ? "rd is zero, so the link value is discarded, which makes this a return." : `PC + 4 is written to ${reg(d.rd)}.`}`;
  if (d.op === "lui") return `${op}: ALUSel passes the B input through, so the U-type immediate ${hex(c.alu)} goes to ${reg(d.rd)}; the A input is unused.`;
  if (d.op === "auipc") return `${op}: the ALU adds the PC and the U-type immediate, giving ${hex(c.alu)} in ${reg(d.rd)}.`;
  const b = c.ctrl.BSel === "rs2" ? `R[${reg(d.rs2)}] = ${val(c.rs2v)}` : `the immediate ${val(d.imm)}`;
  return `${op}: the ALU applies ${c.ctrl.ALUSel} to ${r1} = ${val(c.rs1v)} and ${b}, and ${reg(d.rd)} receives ${val(c.alu)}.`;
}

// ---- Whole figure ---------------------------------------------------------

/** The cycle a figure opens on: a mnemonic (its first execution) or a cycle number. */
export function startIndex(start: unknown, t: Trace): number {
  const s = String(start ?? "");
  if (/^\d+$/.test(s)) return Math.min(Number(s), t.cycles.length - 1);
  const i = t.cycles.findIndex((c) => c.d.op === s);
  return i >= 0 ? i : t.cycles.findIndex((c) => c.d.op === "lw");
}

export function counter(t: Trace, k: number): string {
  return `cycle ${k + 1} of ${t.cycles.length}`;
}

export interface Props {
  start?: unknown;
}

export function render(props: Props): string {
  const t = trace();
  const k = startIndex(props.start, t);
  const c = t.cycles[k];
  return [
    `<figure class="rvd" data-start="${k}">`,
    `<p class="rvd-title">Single-cycle RV32I datapath running <code>sum(a, 4)</code> <span class="rvd-dim">(simulated)</span></p>`,
    `<div class="rvd-controls"><div class="rvd-buttons"><button type="button" name="reset" disabled>Reset</button><button type="button" name="back" disabled aria-label="Back one cycle">◀</button><button type="button" name="step" disabled aria-label="Forward one cycle">▶</button><button type="button" name="play" disabled>Play</button></div><span class="rvd-count" data-part="count">${counter(t, k)}</span></div>`,
    `<div class="rvd-top"><div class="rvd-listing" data-part="listing">${listing(t, k)}</div><div class="rvd-decode"><div data-part="decode">${decodeStrip(c)}</div><p class="rvd-ph">Control signals</p><div class="rvd-chips" data-part="signals">${signals(c)}</div></div></div>`,
    `<div data-part="svg">${datapathSvg(c)}</div>`,
    `<div class="rvd-chips rvd-values" data-part="values">${values(c)}</div>`,
    `<div class="rvd-state" data-part="state">${state(t, k)}</div>`,
    `<p class="rvd-status" data-part="status" aria-live="polite">${status(c)}</p>`,
    `<figcaption>Each step is one clock cycle of a single-cycle core executing the instruction at the PC. Blue wires carry a value the instruction uses; the line inside each multiplexer shows its select. Orange outlines mark the state elements written at the clock edge. Control lines are not drawn; their values are listed above the datapath (* is a don't-care). The program is <code>sum.c</code> compiled by clang 18 with <code>-O2 -march=rv32i</code>; the model's results match the Unicorn emulator cycle by cycle.</figcaption>`,
    `</figure>`,
  ].join("");
}


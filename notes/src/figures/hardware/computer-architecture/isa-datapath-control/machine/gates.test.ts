// The Verilog whose gates are counted says what the tested model says.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Lines, bits, decode } from "./model.ts";
import { type Layout, FORMATS, sources } from "../immediate-wires/model.ts";

const dir = "../../../../../../content/hardware/computer-architecture/isa-datapath-control-experiments/";
const load = (f: string) => readFileSync(new URL(dir + f, import.meta.url), "utf8");
const words: number[] = [...new Set<number>(JSON.parse(load("figure/unicorn.json")).cases.map((c: { word: number }) => c.word))];
const ALU = ["add", "sll", "slt", "sltu", "xor", "srl", "or", "and"];

/** The sixteen output bits for one row of the model. */
function encode(w: number, c: Lines): string {
  const op = w & 127;
  const jump = op === 0x6f || op === 0x67;
  const two = (n: number) => n.toString(2).padStart(2, "0");
  const alu = c.ALUSel === "sub" ? 8 : c.ALUSel === "sra" ? 13 : c.ALUSel === "B" ? 15 : ALU.indexOf(c.ALUSel);
  const pick = (v: unknown, all: unknown[], width: number) => (v === "X" ? "x".repeat(width) : all.indexOf(v).toString(2).padStart(width, "0"));
  return (jump ? "10" : op === 0x63 ? "01" : "00") + pick(c.ImmSel, ["I", "S", "B", "U", "J"], 3) + c.RegWEn + pick(c.BrUn, [0, 1], 1) + pick(c.ASel, ["rs1", "PC"], 1) +
    pick(c.BSel, ["rs2", "imm"], 1) + two(alu >> 2) + two(alu & 3) + (c.MemRW === "write" ? 1 : 0) + pick(c.WBSel, ["ALU", "Mem", "PC+4"], 2);
}

test("both decoders hold the model's rows, open or as 0", () => {
  for (const [file, open] of [["decoder_open.v", "x"], ["decoder_zero.v", "0"]]) {
    const rows = [...load(`gates/${file}`).matchAll(/9'b([01?]+): c=16'b([01x]+);/g)].map((m) => [m[1], m[2]]);
    assert.equal(rows.length, 37);
    for (const w of words) {
      const key = bits(w, 6, 2).toString(2).padStart(5, "0") + bits(w, 14, 12).toString(2).padStart(3, "0") + bits(w, 30, 30);
      const hit = rows.filter(([k]) => [...k].every((ch, i) => ch === "?" || ch === key[i]));
      assert.equal(hit.length, 1);
      assert.equal(hit[0][1], encode(w, decode(w, false, false)!).replaceAll("x", open));
    }
  }
});

test("both immediate units are wired as the figure draws them", () => {
  for (const [file, layout] of [["imm_riscv.v", "riscv"], ["imm_shifted.v", "shifted"]] as [string, Layout][]) {
    const rows = [...load(`gates/${file}`).matchAll(/([01',b]+): y=\{([^}]*)\}/g)].map((m) => m[2]);
    const said = new Set(FORMATS.map((f) => sources(f, layout).reverse().map((s) => (s === null ? "1'b0" : `i[${s}]`)).join(",")));
    assert.deepEqual(new Set(rows), said);
  }
});

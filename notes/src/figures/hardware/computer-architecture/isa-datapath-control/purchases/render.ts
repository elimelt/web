// The loop's instructions in the order they need something new, each with the
// switches it adds. A trapezoid picks one input; a contact lets a write through.
// The branch's are covered by a checkbox each, which works without a script.
import { esc } from "#lib/format.ts";

type Switch = { line: string; from?: string[]; add?: string };
const ROWS: { asm: string; needs: string; buys: Switch[]; covered?: true }[] = [
  { asm: "slli a1, a1, 2", needs: "A shifter, and its result in place of the adder’s.", buys: [{ line: "ALUSel", from: ["add", "sll"] }] },
  { asm: "add a1, a0, a1", needs: "Its second number from a register.", buys: [{ line: "BSel", from: ["rs2", "imm"] }] },
  { asm: "lw a3, 0(a0)", needs: "The word stored at the sum, not the sum.", buys: [{ line: "WBSel", from: ["ALU", "Mem"] }] },
  {
    asm: "bne a0, a1, loop",
    covered: true,
    needs: "To go on at PC + offset, with the offset kept in other bits of the word, and to write no register.",
    buys: [{ line: "PCSel", from: ["PC+4", "ALU"] }, { line: "ASel", from: ["rs1", "PC"] }, { line: "ImmSel", from: ["I", "B"] }, { line: "RegWEn" }],
  },
  { asm: "jalr zero, 0(ra)", needs: "PC + 4 as its result: the address to come back to.", buys: [{ line: "WBSel", from: ["ALU", "Mem", "PC+4"], add: "PC+4" }] },
  { asm: "sw a0, 16(a1)", needs: "To change memory, with its number in yet another set of bits.", buys: [{ line: "MemRW" }, { line: "ImmSel", from: ["I", "B", "S"], add: "S" }] },
];

function glyph(s: Switch): string {
  const n = s.from?.length ?? 0;
  const x = (i: number) => (n === 2 ? 26 + 40 * i : 14 + 32 * i);
  const body = s.from
    ? `${s.from.map((f, i) => `<text class="${s.add === f ? "new" : ""}" x="${x(i)}" y="11" text-anchor="middle">${esc(f)}</text><line x1="${x(i)}" y1="15" x2="${x(i)}" y2="22"/>`).join("")}<polygon points="6,22 86,22 78,33 14,33"/><line x1="46" y1="33" x2="46" y2="40"/>`
    : `<line x1="10" y1="28" x2="32" y2="28"/><line x1="58" y1="28" x2="82" y2="28"/><line x1="32" y1="28" x2="56" y2="17"/><circle cx="32" cy="28" r="2.4"/><circle cx="58" cy="28" r="2.4"/>`;
  return `<span class="${s.add ? "wider" : ""}"><svg viewBox="0 0 92 41" aria-hidden="true">${body}</svg><b>${s.line}</b></span>`;
}

const cover = (inner: string, i: number, n: number): string =>
  `<label class="cover"><input type="checkbox" aria-label="Show switch ${i + 1} of ${n}"><i aria-hidden="true">?</i>${inner}</label>`;

export const render = (): string =>
  ROWS.map((r) => `<div class="row"><p><code>${esc(r.asm)}</code>${r.needs}</p><div>${r.buys.map((s, i) => (r.covered ? cover(glyph(s), i, r.buys.length) : glyph(s))).join("")}</div></div>`).join("");

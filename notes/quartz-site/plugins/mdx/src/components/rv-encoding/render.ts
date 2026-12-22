// Markup for the rv-encoding figure: the 32-bit word as clickable bits under a
// band naming each field, the immediate reassembled below it with a line from
// each instruction bit to the immediate bit it supplies, and the disassembly
// and field values. The build renders the starting word with every control
// disabled; the client redraws the same parts after each flip.

import { esc } from "../../shared/format";
import { bit, decode, hex, immBitOf, opcodeName, parseWord, type Decoded, type Field } from "./model";

export interface Props {
  word?: unknown;
}

export const EXAMPLES: [string, string][] = [
  ["0xFE628CE3", "beq x5, x6, -8"],
  ["0x007302B3", "add x5, x6, x7"],
  ["0xFFF30293", "addi x5, x6, -1"],
  ["0xFE512E23", "sw x5, -4(x2)"],
  ["0x0080006F", "jal x0, 8"],
  ["0x123452B7", "lui x5, 74565"],
];

export const startWord = (w: unknown): number => (typeof w === "string" ? parseWord(w) : typeof w === "number" ? w >>> 0 : null) ?? 0xfe628ce3;

const KINDS: Record<string, string> = {
  opcode: "op",
  rd: "rd",
  rs1: "rs1",
  rs2: "rs2",
  funct3: "fn",
  funct7: "fn",
  funct12: "fn",
  fence: "fn",
  imm: "imm",
  shamt: "imm",
};
const kindOf = (fl: Field | undefined): string => (fl ? KINDS[fl.kind] : "none");

/** The label a field segment shows: its name, or for an immediate piece the immediate bits it holds. */
function segLabel(d: Decoded, fl: Field, hi: number, lo: number): string {
  if (fl.kind === "imm" || fl.kind === "shamt") {
    const a = immBitOf(d, hi);
    const b = immBitOf(d, lo);
    if (a === null || b === null) return "";
    const range = a === b ? `${a}` : `${a}:${b}`;
    return fl.kind === "shamt" ? `shamt` : range;
  }
  return fl.name;
}

function row(d: Decoded, hi: number, lo: number): string {
  const n = hi - lo + 1;
  const col = (i: number) => hi - i + 1;
  // field segments clipped to this row
  const segs: string[] = [];
  const idx = new Set<number>([hi, lo]);
  let i = hi;
  while (i >= lo) {
    const fl = d.fields.find((x) => x.hi >= i && x.lo <= i);
    const top = i;
    let bot = i;
    if (fl) bot = Math.max(fl.lo, lo);
    else while (bot - 1 >= lo && !d.fields.some((x) => x.hi >= bot - 1 && x.lo <= bot - 1)) bot--;
    const label = fl ? segLabel(d, fl, top, bot) : "";
    const title = fl ? `${fl.name}: bits ${fl.hi}:${fl.lo}` : "not decoded";
    segs.push(`<span class="rv-encoding-seg rv-encoding-k-${kindOf(fl)}" style="grid-column:${col(top)} / ${col(bot) + 1}" title="${esc(title)}">${esc(label)}</span>`);
    idx.add(top);
    idx.add(bot);
    i = bot - 1;
  }
  const buttons: string[] = [];
  for (let b = hi; b >= lo; b--) {
    const fl = d.fields.find((x) => x.hi >= b && x.lo <= b);
    const k = immBitOf(d, b);
    const role = fl ? (k !== null && fl.kind === "imm" ? `imm[${k}]` : fl.name) : "undecoded";
    const v = bit(d.word, b);
    buttons.push(
      `<button type="button" name="bit" data-bit="${b}" class="rv-encoding-bit rv-encoding-k-${kindOf(fl)}" aria-label="bit ${b}, ${v}, ${esc(role)}" aria-pressed="${v === 1}" disabled>${v}</button>`,
    );
  }
  const nums = [...idx]
    .sort((a, b) => b - a)
    .map((b) => `<span style="grid-column:${col(b)}">${b}</span>`)
    .join("");
  return `<div class="rv-encoding-row" style="--rv-encoding-n:${n}"><div class="rv-encoding-idx" aria-hidden="true">${nums}</div><div class="rv-encoding-band" aria-hidden="true">${segs.join("")}</div><div class="rv-encoding-bits">${buttons.join("")}</div></div>`;
}

/** Both layouts of the word: one row of 32 on the page, two rows of 16 on a phone. */
export function word(d: Decoded): string {
  return `<div class="rv-encoding-wide">${row(d, 31, 0)}</div><div class="rv-encoding-narrow">${row(d, 31, 16)}${row(d, 15, 0)}</div>`;
}

export function immBlock(d: Decoded): string {
  const strip: string[] = [];
  for (let b = 31; b >= 0; b--) {
    const fl = d.fields.find((x) => x.hi >= b && x.lo <= b);
    strip.push(`<span class="rv-encoding-k-${kindOf(fl)}">${bit(d.word, b)}</span>`);
  }
  const lines: string[] = [];
  const cells: string[] = [];
  const marks: string[] = [];
  const map = d.imm;
  for (let k = 31; k >= 0; k--) {
    const c = 31 - k;
    const s = map?.find((x) => x.k === k);
    if (!s) {
      cells.push(`<span class="rv-encoding-ic rv-encoding-ic-none"></span>`);
      continue;
    }
    if ("j" in s) {
      const x1 = 31 - s.j + 0.5;
      lines.push(`<line data-j="${s.j}" x1="${x1}" y1="0" x2="${c + 0.5}" y2="10"/>`);
      cells.push(`<span class="rv-encoding-ic" data-j="${s.j}" title="imm[${k}] = bit ${s.j}">${bit(d.word, s.j)}</span>`);
    } else if ("sign" in s) {
      cells.push(`<span class="rv-encoding-ic rv-encoding-ic-sign" title="imm[${k}] = bit 31 (sign extension)">${bit(d.word, 31)}</span>`);
    } else {
      cells.push(`<span class="rv-encoding-ic rv-encoding-ic-zero" title="imm[${k}] is always 0">0</span>`);
    }
  }
  // immediate bit numbers at the ends of each run of explicit bits
  if (map) {
    const explicit = map.filter((s) => "j" in s || "zero" in s).map((s) => s.k);
    const top = Math.max(...explicit);
    const ks = new Set([top, 0, ...map.filter((s) => "j" in s).map((s) => s.k).filter((k) => k % 4 === 0 && k !== 0 && k <= top - 2)]);
    for (const k of [...ks].sort((a, b) => b - a)) {
      marks.push(`<span style="grid-column:${32 - k}">${k}</span>`);
    }
  }
  const v = d.immValue;
  let value = "";
  if (map && v !== null) {
    const signBits = map.filter((s) => "sign" in s).map((s) => s.k);
    const zeroBits = map.filter((s) => "zero" in s).map((s) => s.k);
    const span = (ks: number[]) => (ks.length === 1 ? `bit ${ks[0]}` : `bits ${Math.max(...ks)}:${Math.min(...ks)}`);
    const parts = [`imm = <strong>${v}</strong> (${hex(v)})`];
    if (signBits.length) parts.push(`${span(signBits)} copy instruction bit 31`);
    if (zeroBits.length) parts.push(`${span(zeroBits)} ${zeroBits.length === 1 ? "is" : "are"} always 0`);
    value = parts.join("; ") + ".";
  } else {
    value = d.fmt === "R" ? "R-type: no immediate." : d.fmt ? "No immediate in this instruction." : "No format: the opcode is not RV32I.";
  }
  return `<div class="rv-encoding-strip" aria-hidden="true">${strip.join("")}</div>
<svg class="rv-encoding-arrows" viewBox="0 0 32 10" preserveAspectRatio="none" aria-hidden="true">${lines.join("")}</svg>
<div class="rv-encoding-immrow" aria-hidden="true">${cells.join("")}</div>
<div class="rv-encoding-immidx" aria-hidden="true">${marks.join("")}</div>
<p class="rv-encoding-immval" data-part="immval">${value}</p>`;
}

const FMT_NAME: Record<string, string> = { R: "R-type", I: "I-type", S: "S-type", B: "B-type", U: "U-type", J: "J-type" };

export function asm(d: Decoded): { text: string; fmt: string; ok: boolean } {
  if (d.text) return { text: d.text, fmt: `${FMT_NAME[d.fmt!]}`, ok: true };
  return { text: "not RV32I", fmt: d.why, ok: false };
}

function fieldValue(d: Decoded, fl: Field): string {
  if (fl.kind === "rd" || fl.kind === "rs1" || fl.kind === "rs2") return `x${fl.value}`;
  if (fl.kind === "opcode") return opcodeName(d.word) ?? "";
  if (fl.kind === "shamt") return `${fl.value}`;
  return "";
}

export function fields(d: Decoded): string {
  return d.fields
    .map((fl) => {
      const b = fl.value.toString(2).padStart(fl.hi - fl.lo + 1, "0");
      const v = fieldValue(d, fl);
      return `<li class="rv-encoding-k-${kindOf(fl)}"><span class="rv-encoding-fname">${esc(fl.name)}</span> <span class="rv-encoding-fbits">[${fl.hi}:${fl.lo}]</span> <code>${b}</code>${v ? ` <span class="rv-encoding-fval">${esc(v)}</span>` : ""}</li>`;
    })
    .join("");
}

function examples(w: number): string {
  const cur = hex(w);
  const known = EXAMPLES.some(([h]) => h === cur);
  const opts = EXAMPLES.map(([h, t]) => `<option value="${h}"${h === cur ? " selected" : ""}>${esc(t)}</option>`).join("");
  return `<option value=""${known ? "" : " selected"}>start from…</option>${opts}`;
}

export function render(props: Props = {}): string {
  const w = startWord(props.word);
  const d = decode(w);
  const a = asm(d);
  return `<figure class="rv-encoding" data-word="${hex(w)}" aria-label="An RV32I instruction word whose bits can be flipped, with its fields, immediate and disassembly">
<div class="rv-encoding-word" data-part="word" role="group" aria-label="Instruction bits 31 to 0; press a bit to flip it">${word(d)}</div>
<div class="rv-encoding-imm" data-part="imm">${immBlock(d)}</div>
<div class="rv-encoding-out">
<label class="rv-encoding-hex"><span>word</span><input type="text" name="word" value="${hex(w)}" spellcheck="false" autocomplete="off" aria-label="Instruction word in hex" disabled></label>
<code class="rv-encoding-asm" data-part="asm" data-ok="${a.ok}" aria-live="polite">${esc(a.text)}</code>
<select name="example" aria-label="Start from an example instruction" disabled>${examples(w)}</select>
</div>
<p class="rv-encoding-fmt" data-part="fmt">${esc(a.fmt)}</p>
<ul class="rv-encoding-fields" data-part="fields">${fields(d)}</ul>
<figcaption>Press any bit to flip it. The band above the bits names each field of the format the opcode selects; orange pieces are immediate bits, labelled with the immediate bits they hold, and the lines show where each lands in the reassembled immediate. Decoded in the browser by an RV32I decoder checked against <code>llvm-mc</code>.</figcaption>
</figure>`;
}

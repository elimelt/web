// The immediate generator as wires: instruction bits below, immediate bits
// above, each bit under its own number, so a bit that stays put goes straight up.
import { FORMATS, type Format, type Layout, choices, sources, wires } from "./model.ts";

/** A wide drawing and one for phones, from the same numbers. */
const SIZES = [
  { name: "wide", w: 656, cell: 20.5, font: 11, gap: 150, all: true },
  { name: "phone", w: 352, cell: 11, font: 10, gap: 150, all: false },
];
const LABELS_IMM = [31, 20, 11, 5, 0];
const LABELS_INST = [31, 25, 20, 12, 7];
const STEP = 9;

function drawing(size: (typeof SIZES)[number], layout: Layout, f: Format): string {
  const { w, cell, font, gap } = size;
  const x = (bit: number) => w - (bit + 0.5) * cell;
  const top = 5 * STEP + 6;
  const row = 17;
  const y0 = top + row;
  const y1 = y0 + gap;
  const mine = sources(f, layout);
  const signs = mine.flatMap((s, i) => (s === 31 ? [i] : []));
  const bars = choices(layout)
    .map((c, i) => c.map((_, j) => `<rect class="${c.length > 3 ? "many" : ""}" x="${x(i) - cell / 2 + 1}" y="${top - (j + 1) * STEP}" width="${cell - 2}" height="${STEP - 1.5}"/>`).join(""))
    .join("");
  const line = (from: number, to: number, cls: string) => `<line class="${cls}" x1="${x(from)}" y1="${y1}" x2="${x(to)}" y2="${y0}"/>`;
  const others = wires(layout).filter(([from, to]) => mine[to] !== from);
  const used = mine.flatMap((from, to) => (from !== null && from !== 31 ? [[from, to]] : []));
  const fan = signs.length ? `<polygon class="fan" points="${x(31)},${y1} ${x(31) - cell / 2 + 1},${y0} ${x(signs[0]) + cell / 2 - 1},${y0}"/>` : "";
  const cells = (low: number, y: number, on: (i: number) => boolean, labels: number[]) =>
    Array.from({ length: 32 - low }, (_, k) => {
      const i = k + low;
      const text = size.all || labels.includes(i) ? `<text x="${x(i)}" y="${y + 12.3}" text-anchor="middle" font-size="${font}">${i}</text>` : "";
      return `<rect class="bit${on(i) ? " on" : ""}" x="${x(i) - cell / 2 + 0.75}" y="${y}" width="${cell - 1.5}" height="${row}" rx="2"/>${text}`;
    }).join("");
  return `<svg class="${size.name}" viewBox="0 0 ${w} ${y1 + row}" role="img" aria-label="Wires from instruction bits 31 to 7 to immediate bits 31 to 0, with those of the ${f} format marked"><g class="bars">${bars}</g>${fan}${others.map(([a, b]) => line(a, b, "other")).join("")}${used.map(([a, b]) => line(a, b, "used")).join("")}${cells(0, top, (i) => mine[i] !== null, LABELS_IMM)}${cells(7, y1, (i) => mine.includes(i), LABELS_INST)}</svg>`;
}

const WORDS: Record<Format, string> = { I: "loads, addi", S: "stores", B: "branches", U: "lui, auipc", J: "jal" };
const radio = (name: string, value: string, label: string, on: boolean, live: boolean) =>
  `<label><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""}${live ? "" : " disabled"}><span>${label}</span></label>`;

export const picture = (layout: Layout, f: Format): string => SIZES.map((s) => drawing(s, layout, f)).join("");
export const tally = (layout: Layout): string => `<b>${wires(layout).length}</b> wires, and a further fan from bit 31 for the sign`;

export function render(): string {
  return `<div class="iw-pick"><fieldset><legend>Branch and jump offsets</legend>${radio("iw-layout", "riscv", "as in RISC-V", true, false)}${radio("iw-layout", "shifted", "shifted left by one", false, false)}</fieldset>
<fieldset><legend>ImmSel</legend>${FORMATS.map((f) => radio("iw-format", f, f, f === "B", false)).join("")}</fieldset></div>
<p class="iw-row">Sources of each immediate bit, one bar per source</p>
<div data-part="picture">${picture("riscv", "B")}</div>
<p class="iw-row">Bits of the instruction <span data-part="words">In blue: ${WORDS.B}</span></p>
<p class="iw-tally" data-part="tally" aria-live="polite">${tally("riscv")}</p>`;
}
export const words = (f: Format): string => `In blue: ${WORDS[f]}`;

// The same reads under both of Linux's list designs, both recorded: how much of the hot file is in memory along the scan.

import { SETUP } from "../scan-board/model.ts";
import { recorded } from "../scan-board/recorded.ts";
import { X0, X1, slots, x } from "../scan-board/render.ts";

export const FIRST = [0, 16];
const W = 480;
const HIGH = 58;
const ROWS = [
  { which: "lists", name: "two lists", top: 24 },
  { which: "gens", name: "generations", top: 24 + HIGH + 34 },
] as const;
const H = ROWS[1].top + HIGH + 40;
const n = (v: number) => (Math.round(v * 10) / 10).toString();

export function drawing(reads: number[]): string {
  const rows = ROWS.map(({ which, name, top }) => {
    const yy = (v: number) => n(top + HIGH * (1 - v));
    const pts = recorded(which, reads).map((v, i) => `L${n(x(i * SETUP.step))} ${yy(v)}`).join("");
    return `<text class="tk-name" x="0" y="${top - 9}">${name}</text><path class="tk-${which}" d="M${X0} ${top + HIGH}${pts}L${X1} ${top + HIGH}z"/><path class="tk-axis" d="M${X0} ${top}V${top + HIGH}H${X1}"/><text x="${X0 - 5}" y="${top + 9}" text-anchor="end">all</text><text x="${X0 - 5}" y="${top + HIGH}" text-anchor="end">none</text>`;
  }).join("");
  const marks = [...new Set(reads)].flatMap((r) => ROWS.map(({ top }) => `<line class="tk-read" x1="${n(x(r))}" x2="${n(x(r))}" y1="${top}" y2="${top + HIGH}"/>`)).join("");
  const under = ROWS[1].top + HIGH;
  const ticks = [0, 64, 128, 192, 256].map((m) => `<text x="${n(x(m))}" y="${under + 16}" text-anchor="${m === 256 ? "end" : "middle"}">${m}${m === 256 ? " MB" : ""}</text>`).join("");
  return `${rows}${marks}${ticks}<text x="${X1}" y="${under + 33}" text-anchor="end">scanned so far</text>`;
}
const words = (v: number) => (v > 0.99 ? "all of it" : v < 0.01 ? "none of it" : `${Math.round(100 * v)}%`);
export function verdict(reads: number[]): string {
  const [a, b] = ROWS.map((r) => recorded(r.which, reads).at(-1)!);
  return `Left at the end: with two lists <b>${words(a)}</b>, with generations <b>${words(b)}</b>.`;
}
export const label = (reads: number[]) => `Share of the hot file in memory during the scan, with reads at ${reads.join(", ")} MB. ${verdict(reads).replace(/<[^>]+>/g, "")}`;

export function render(): string {
  return `<div class="rb-slots" data-part="slots" role="group" aria-label="When the hot file is read">${slots(FIRST)}</div>
<svg viewBox="0 0 ${W} ${H}" data-part="drawing" role="img" aria-label="${label(FIRST)}">${drawing(FIRST)}</svg>
<p class="tk-verdict" data-part="verdict" aria-live="polite">${verdict(FIRST)}</p>`;
}

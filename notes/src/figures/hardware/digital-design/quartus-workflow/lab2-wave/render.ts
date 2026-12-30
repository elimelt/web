import { high, picture } from "./model.ts";

const img = (x: number, y: number, w: number, h: number, vx: number, vw: number) =>
  `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${vx} 0 ${vw} ${picture.h}" preserveAspectRatio="none"><image href="${picture.src}" width="${picture.w}" height="${picture.h}"/></svg>`;

const box = (x: number, y: number, w: number, lines: string[], size: number) => {
  const h = lines.length * size * 1.35 + size * 0.75;
  return `<g class="note"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/>${lines.map((l, i) =>
    `<text x="${x + size * 0.6}" y="${y + size * (1.25 + i * 1.35)}" font-size="${size}">${l}</text>`).join("")}</g>`;
};
const line = (d: string) => `<path class="lead" d="${d}" fill="none"/>`;

/** `shift` moves a column of the picture to where the drawing puts it. */
function marks(shift: number, right: number, size: number) {
  const [a, b] = high.d1[0].map((v) => v + shift);
  const x = b + 14;
  const red = 138;
  return [
    box(right - red - 12, 36, red, ["LEDR[9:1] are x"], size),
    line(`M${b + 1} 173L${x + 8} 158`),
    box(x, 131, 122, ["LEDR[0] is 1"], size),
    `<rect class="ring" x="${a - 5}" y="372" width="${b - a + 10}" height="34" rx="4"/>`,
    line(`M${b + 5} 374L${x + 8} 352`),
    box(x, 325, 164, ["d1 and d2 are both 1"], size),
  ].join("");
}

export const ALT = "ModelSim's Wave window for the Lab 2 test bench. At the cursor SW is 0001000100, d1 and d2 are both 1, and LEDR[0] is 1. d1 pulses four times in the picture, d2 is 1 for one long stretch, and LEDR[9:1] are red lines marked X.";

export function render(): string {
  const { w, h } = picture;
  // On a phone: the names, then the waves around the cursor.
  const names = 128, from = 305, span = 292, pw = names + span;
  return `<svg class="full" viewBox="0 0 ${w} ${h}" role="img" aria-label="${ALT}">${img(0, 0, w, h, 0, w)}${marks(0, w, 14)}</svg>
<svg class="part" viewBox="0 0 ${pw} ${h}" role="img" aria-label="${ALT}">${img(0, 0, names, h, 28, names)}${img(names, 0, span, h, from, span)}${marks(names - from, pw, 14)}</svg>`;
}

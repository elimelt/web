// How much of each part there is in the smeared file, against what rounding alone puts there.

import { FULL, N, fileShares, perPart, sharesOf } from "../parts/model.ts";
import { ERROR_FLOOR } from "../parts/render.ts";

export const inFile = perPart(fileShares);
export const beforeRounding = perPart(sharesOf(FULL));
/** Where the photo and the rounding put equally much into a part, a dot stands here. */
export const EQUAL = Math.SQRT2 * ERROR_FLOOR;
/** The first part whose dot is below that. It needs only the file. */
export const drowned = inFile.findIndex((s) => s < EQUAL) + 1;

const W = 640;
const H = 250;
const [TOP, BOTTOM] = [3.3, -2.2];
const x = (part: number): number => ((part - 1) / (N - 1)) * W;
const y = (v: number): number => ((TOP - Math.log10(v)) / (TOP - BOTTOM)) * H;
const tick = (part: number): string =>
  `<text class="ss-tick" x="${x(part).toFixed(1)}" y="${H + 24}" text-anchor="${part === 1 ? "start" : part === N ? "end" : "middle"}">${part === 1 ? "term 1" : part}</text>`;

export function render(): string {
  const line = beforeRounding.map((s, i) => [x(i + 1), y(s)]).filter(([, at]) => at <= H);
  const floor = y(ERROR_FLOOR);
  const at = [x(drowned), y(inFile[drowned - 1])].map((v) => v.toFixed(1));
  const powers = [1000, 10, 0.1].map((v) => `<text class="ss-tick" x="-8" y="${y(v).toFixed(1)}" dy=".35em" text-anchor="end">${v === 1000 ? "1,000" : v}</text>`).join("");
  return `<svg viewBox="-72 -8 720 290" role="img" aria-label="One dot for each term of the blurred photo. The dots fall from about 1,000 grey levels, reach 0.29 a little before term 64 and stay there. A ring marks term 57, the first below 0.41, and a line shows the amount from the photo alone, which keeps falling">
<line class="ss-floor" x1="0" x2="${W}" y1="${floor.toFixed(1)}" y2="${floor.toFixed(1)}"/>
${inFile.map((s, i) => `<circle cx="${x(i + 1).toFixed(1)}" cy="${y(s).toFixed(1)}" r="2.6"/>`).join("")}
<text x="${W}" y="${(floor - 16).toFixed(1)}" text-anchor="end">rounding error, 0.29</text>
<g class="ss-truth"><path d="M${line.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join("L")}"/><circle class="ss-ring" cx="${at[0]}" cy="${at[1]}" r="8"/>
<text x="${at[0]}" y="${(Number(at[1]) - 18).toFixed(1)}" text-anchor="middle">${drowned}</text>
<text class="ss-quiet" x="${(x(line.findIndex(([, v]) => v > floor + 48) + 1) + 16).toFixed(1)}" y="${(floor + 48).toFixed(1)}">from the photo alone</text></g>
${powers}
${[1, 32, 64, 96, N].map(tick).join("")}
</svg>
<p>Grey levels that each term measures in the saved file (RMS over its rows). The ring marks the first dot below 0.41, and the line shows the photo's contribution without the rounding.</p>`;
}

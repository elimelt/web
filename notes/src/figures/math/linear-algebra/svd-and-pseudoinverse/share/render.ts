// How much of each part there is in the smeared file, against what rounding alone puts there.

import { FULL, N, fileShares, perPart, sharesOf } from "../parts/model.ts";
import { ERROR_FLOOR } from "../parts/render.ts";

export const inFile = perPart(fileShares);
export const beforeRounding = perPart(sharesOf(FULL));
/** The first part in which rounding outweighs the picture. */
export const meet = beforeRounding.findIndex((s) => s < ERROR_FLOOR) + 1;

const W = 640;
const H = 250;
const [TOP, BOTTOM] = [3.3, -4.2];
const x = (part: number): number => ((part - 1) / (N - 1)) * W;
const y = (v: number): number => ((TOP - Math.log10(v)) / (TOP - BOTTOM)) * H;

export function render(): string {
  const line = beforeRounding.map((s, i) => [x(i + 1), y(s)]).filter(([, at]) => at <= H);
  const floor = y(ERROR_FLOOR);
  const powers = [1000, 1, 0.001].map((v) => `<text class="ss-tick" x="-8" y="${y(v).toFixed(1)}" dy=".35em" text-anchor="end">${v === 1000 ? "1,000" : v}</text>`).join("");
  return `<svg viewBox="-52 -8 700 300" role="img" aria-label="What each part holds of the smeared photo falls from about 1,000 grey levels until it reaches 0.29 near part 57, and stays there">
<line class="ss-floor" x1="0" x2="${W}" y1="${floor.toFixed(1)}" y2="${floor.toFixed(1)}"/>
<path class="ss-before" d="M${line.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join("L")}"/>
<line class="ss-cut" x1="${x(meet).toFixed(1)}" x2="${x(meet).toFixed(1)}" y1="0" y2="${H}"/>
${inFile.map((s, i) => `<circle cx="${x(i + 1).toFixed(1)}" cy="${y(s).toFixed(1)}" r="2.6"/>`).join("")}
${powers}
<text x="${(x(meet) + 8).toFixed(1)}" y="26">the picture ends here</text>
<text x="${W}" y="${(floor - 16).toFixed(1)}" text-anchor="end">rounding error, 0.29</text>
<text class="ss-quiet" x="${(line.at(-1)![0] + 10).toFixed(1)}" y="${H - 18}">the smear before rounding</text>
<text class="ss-tick" x="0" y="${H + 24}">part 1</text><text class="ss-tick" x="${x(meet).toFixed(1)}" y="${H + 24}" text-anchor="middle">${meet}</text><text class="ss-tick" x="${W}" y="${H + 24}" text-anchor="end">${N}</text>
</svg>
<p>Grey levels in each part of the smeared photo, root mean square over its rows.</p>`;
}

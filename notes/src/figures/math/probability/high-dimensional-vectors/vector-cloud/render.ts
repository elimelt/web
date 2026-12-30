import { count } from "#lib/format.ts";
import { SIZES, cloud, type Cloud } from "./model.ts";

/** Pixels per sqrt(d), and the largest length with room in the drawing. */
const UNIT = 100;
export const REACH = 2.45;
const W = 2 * REACH * UNIT;
const H = REACH * UNIT;
export const START = SIZES.indexOf(768);

export const at = ([along, across]: [number, number]): [string, string] => [((along + REACH) * UNIT).toFixed(1), (H - across * UNIT).toFixed(1)];

/** The part of the half disc that holds 95% of the angles. */
export function wedge(off: number): string {
  const s = Math.sin((off * Math.PI) / 180) * H;
  const c = Math.cos((off * Math.PI) / 180) * H;
  return `M${W / 2} ${H}L${(W / 2 - s).toFixed(1)} ${(H - c).toFixed(1)}A${H} ${H} 0 0 1 ${(W / 2 + s).toFixed(1)} ${(H - c).toFixed(1)}Z`;
}

export const words = (c: Cloud, d: number): { angles: string; lengths: string; shares: string } => {
  const root = Math.sqrt(d);
  return {
    angles: `${(90 - c.off).toFixed(1)}° to ${(90 + c.off).toFixed(1)}°`,
    lengths: `${(c.short * root).toFixed(1)} to ${(c.long * root).toFixed(1)}`,
    shares: `${c.short.toFixed(2)} to ${c.long.toFixed(2)}`,
  };
};

function panel(d: number, live: boolean): string {
  const c = cloud(d);
  const w = words(c, d);
  const dots = c.dots
    .map((p) => {
      const [x, y] = at(p);
      return `<circle cx="${x}" cy="${y}" r="3"/>`;
    })
    .join("");
  const name = live ? ` data-part="live"` : "";
  return `<div class="vc-panel"${name}>
<p class="vc-title">${live ? `<label>In <output name="size">${count(d)}</output> dimensions <input type="range" name="d" min="0" max="${SIZES.length - 1}" step="1" value="${START}" aria-valuetext="${d} dimensions" disabled></label>` : `In ${d} dimensions`}</p>
<svg viewBox="0 -22 ${W} ${H + 44}" role="img" aria-label="Half disc with the arrow along its right edge; the vectors as dots by angle and length">
<path class="vc-wedge" fill="currentColor" fill-opacity="0.1" d="${wedge(c.off)}"/>
<path class="vc-frame" fill="none" stroke="currentColor" d="M0 ${H}A${H} ${H} 0 0 1 ${W} ${H}Z"/>
<path class="vc-ring" fill="none" stroke="currentColor" stroke-dasharray="4 4" d="M${W / 2 - UNIT} ${H}A${UNIT} ${UNIT} 0 0 1 ${W / 2 + UNIT} ${H}"/>
<g class="vc-dots" fill="currentColor" fill-opacity="0.65">${dots}</g>
<path class="vc-arrow" fill="none" stroke="currentColor" stroke-width="3" d="M${W / 2} ${H}H${W / 2 + UNIT}m-9 -6l9 6l-9 6"/>
<text x="${W / 2}" y="-4" text-anchor="middle">90°</text>
<text x="${W}" y="${H + 20}" text-anchor="end">0°</text><text x="0" y="${H + 20}">180°</text>
<text x="${W / 2 + UNIT}" y="${H + 20}" text-anchor="middle">√d</text>
</svg>
<p class="vc-read">95% of angles (shaded): <output name="angles">${w.angles}</output><br>95% of lengths: <output name="lengths">${w.lengths}</output><br>in units of √d: <output name="shares">${w.shares}</output></p>
</div>`;
}

export const render = (): string => `${panel(3, false)}${panel(SIZES[START], true)}`;

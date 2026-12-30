// Markup for the wall. It is drawn in units of a tenth of a call's width and
// stretched to the figure, so nothing here depends on a measured size.

import { count } from "#lib/format.ts";
import { CALLS, COLS, RECORDED, ROWS, SLOW, WALLS, slowPages, type Placing, type Size } from "./model.ts";

export const START: { placing: Placing; size: Size } = { placing: "scattered", size: 64 };

const W = 10; // one call
const H = 5;

export const place = (call: number): string => `translate(${(call % COLS) * W}px, ${Math.floor(call / COLS) * H}px)`;

/** One outline per slow page. */
export const bandsPath = (placing: Placing, size: Size): string =>
  slowPages(WALLS[placing], size)
    .map((p) => {
      const first = p * size;
      return `M${(first % COLS) * W} ${Math.floor(first / COLS) * H}h${size * W}v${H}h${-size * W}z`;
    })
    .join("");

/** The joints between pages: every row, and upright ones where a row holds several pages. */
export function jointsPath(size: Size): string {
  let d = "";
  for (let r = 1; r < ROWS; r++) d += `M0 ${r * H - 0.5}h${COLS * W}v1H0z`;
  if (size > 1) for (let c = size; c < COLS; c += size) d += `M${c * W - 1.5} 0h3v${ROWS * H}h-3z`;
  return d;
}

const FAINT = Array.from({ length: COLS - 1 }, (_, i) => `M${(i + 1) * W - 0.5} 0h1v${ROWS * H}h-1z`).join("");

export const share = (slow: number, pages: number): string => {
  const v = (100 * slow) / pages;
  return `${v < 10 && v % 1 ? v.toFixed(1) : Math.round(v)}%`;
};

export const calls = (size: Size): string => `${size} ${size === 1 ? "call" : "calls"}`;

export function stateHtml(placing: Placing, size: Size): string {
  const slow = slowPages(WALLS[placing], size).length;
  const pages = CALLS / size;
  let how = `The ${SLOW} slow calls are placed at random.`;
  if (placing === "together") {
    const share = `${(RECORDED * 100).toFixed(1)}%`;
    how = `The same ${SLOW} slow calls, clustered to match the Redis measurement, in which ${share} of 64-call pages were slow. The exact placement was not recorded.`;
  }
  return `<strong>${slow} of ${count(pages)} pages are slow: ${share(slow, pages)}</strong> <span>${how}</span>`;
}

export const buttonText = (placing: Placing): string => (placing === "scattered" ? "Cluster the slow calls" : "Scatter the slow calls");

export const edgeText = (placing: Placing, size: Size): string => `${calls(size)} per page, ${slowPages(WALLS[placing], size).length} of ${count(CALLS / size)} pages slow`;

export function render(): string {
  const { placing, size } = START;
  const slow = WALLS[placing].map((c) => `<rect class="sw-slow" width="${W - 1}" height="${H - 1}" x="0.5" y="0.5" style="transform:${place(c)}"/>`).join("");
  return `<div class="sw-wall" data-part="wall" style="--page:${size / COLS}">
<div class="sw-page"><span data-part="label">one page: ${calls(size)}</span></div>
<svg viewBox="0 0 ${COLS * W} ${ROWS * H}" preserveAspectRatio="none" role="img" aria-label="${count(CALLS)} server calls in rows of ${COLS}, ${SLOW} of them slow">
<rect class="sw-calls" width="${COLS * W}" height="${ROWS * H}"/>
<path class="sw-faint" d="${FAINT}"/>
<path class="sw-bands" data-part="bands" d="${bandsPath(placing, size)}"/>
<path class="sw-joints" data-part="joints" d="${jointsPath(size)}"/>
<g data-part="slow">${slow}</g>
</svg>
<div class="sw-edge" data-part="edge" role="slider" tabindex="0" aria-label="Calls per page" aria-orientation="horizontal" aria-valuemin="1" aria-valuemax="${COLS}" aria-valuenow="${size}" aria-valuetext="${edgeText(placing, size)}"><i></i></div>
</div>
<p class="sw-key"><span style="white-space:nowrap"><i class="sw-k-fast"></i> a call</span> <span style="white-space:nowrap"><i class="sw-k-slow"></i> a slow call</span> <span style="white-space:nowrap"><i class="sw-k-band"></i> a slow page</span></p>
<div class="sw-foot"><p data-part="state" aria-live="polite">${stateHtml(placing, size)}</p>
<button type="button" name="move" disabled>${buttonText(placing)}</button></div>`;
}

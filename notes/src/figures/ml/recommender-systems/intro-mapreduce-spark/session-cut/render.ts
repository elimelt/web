// Markup for the session cut: gaps as bars, a line where a session ends, and
// under them the pair records that this cut makes, on one scale for all cuts.

import { count } from "#lib/format.ts";
import { BINS, LIMITS, NEVER, PAIRS, SESSIONS } from "./model.ts";

export const START = LIMITS.indexOf(200);
const W = 340;
const STEP = W / NEVER;
const TOP = 24;
const BASE = 124;
const MOST = Math.max(...BINS.slice(1));
const f = (x: number): string => x.toFixed(1);
/** Where a cut at limit i stands: to the right of the last gap it lets through. */
const at = (i: number): number => i * STEP;
const million = (n: number): string => `${Math.round(n / 1e6)} million`;

export function svgInner(cut: number): string {
  // The bar for gaps of none is not drawn: 3.1 million would flatten the rest.
  const bars = BINS.slice(1)
    .map((n, i) => {
      const h = (n / MOST) * (BASE - TOP);
      return `<rect class="${i < cut ? "sc-in" : "sc-out"}" x="${f(at(i) + 0.8)}" y="${f(BASE - h)}" width="${f(STEP - 1.6)}" height="${f(h)}"/>`;
    })
    .join("");
  const ticks = [1, 25, 200, 3200, 51200, 819200]
    .map((limit) => {
      const x = at(LIMITS.indexOf(limit));
      return `<path class="sc-tick" d="M${f(x)} ${BASE}v4"/><text class="sc-mid" x="${f(x)}" y="${BASE + 15}">${count(limit)}</text>`;
    })
    .join("");
  const x = Math.min(Math.max(at(cut), 0.6), W - 0.6);
  const sides = `${x > 76 ? `<text class="sc-end" x="${f(x - 5)}" y="10">same session</text>` : ""}${x < W - 74 ? `<text x="${f(x + 5)}" y="10">new session</text>` : ""}`;
  const y = BASE + 48;
  return `${bars}<path class="sc-base" d="M0 ${BASE}H${W}"/>${ticks}<text x="0" y="${BASE + 30}">ratings by others between two by one person</text>
<path class="sc-cut" d="M${f(x)} 0V${BASE}"/>${sides}<rect class="sc-all" x="0" y="${y}" width="${W}" height="9"/><rect class="sc-pairs" x="0" y="${y}" width="${f((PAIRS[cut] / PAIRS[NEVER]) * W)}" height="9"/>`;
}

export const cutLabel = (cut: number): string => (cut === NEVER ? "never" : cut === 0 ? "at any rating by someone else" : `after more than ${count(LIMITS[cut])} by others`);

export const totalHtml = (cut: number): string => `${count(SESSIONS[cut])} sessions, <b>${million(PAIRS[cut])}</b> pair records of ${million(PAIRS[NEVER])} at most`;

export function render(): string {
  return `<svg viewBox="0 0 ${W} ${BASE + 58}" data-part="svg" role="img" aria-label="Bars for gaps between two ratings by one person, in ratings by others. Short gaps are common, gaps around 200 the rarest, and gaps of many thousands common again.">${svgInner(START)}</svg>
<div class="sc-foot"><span data-part="total" aria-live="polite">${totalHtml(START)}</span>
<label>A session ends <output name="cut-label">${cutLabel(START)}</output><input type="range" name="cut" min="0" max="${NEVER}" step="1" value="${START}" aria-label="Ratings by others that end a session" aria-valuetext="${cutLabel(START)}" disabled></label></div>`;
}

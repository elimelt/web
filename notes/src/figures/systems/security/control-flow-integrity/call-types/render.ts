// A bar for each function type: as wide as its number of calls, as high as the number of functions its check accepts.

import { count, esc } from "#lib/format.ts";
import { CALLS, find, MARKED, POINTED, STARTS, TYPES } from "./model.ts";

const W = 480;
const X0 = 42;
const TOP = 26;
const BASE = 226;
const H = BASE + 38;
/** The height of 1 above the base line, so that a bar for one function can be seen. */
const ONE = 14;
const DECADE = (BASE - ONE - TOP) / Math.log10(MARKED);
export const FIRST = find("void (void *)");

const r = (n: number) => Math.round(n * 10) / 10;
export const x = (calls: number) => X0 + (calls / CALLS) * (W - X0);
/** The number of calls left of a place given in the drawing's units. */
export const callAt = (px: number) => ((px - X0) / (W - X0)) * CALLS;
export const y = (n: number) => (n === 0 ? BASE : BASE - ONE - Math.log10(n) * DECADE);

export function drawing(at: number): string {
  const ticks = [1, 10, 100, 1000]
    .map((n) => `<line class="ct-grid" x1="${X0}" x2="${W}" y1="${r(y(n))}" y2="${r(y(n))}"/><text x="${X0 - 6}" y="${r(y(n)) + 4}" text-anchor="end">${count(n)}</text>`)
    .join("");
  const outline = TYPES.map((t, i) => `V${r(y(t.accepted))}H${r(x(STARTS[i + 1]))}`).join("");
  const t = TYPES[at];
  const left = x(STARTS[at]);
  const wide = Math.max(3, x(STARTS[at + 1]) - left);
  const from = Math.min(left, W - wide);
  const middle = r(from + wide / 2);
  const limit = (n: number, words: string) =>
    `<line class="ct-limit" x1="${X0}" x2="${W}" y1="${r(y(n))}" y2="${r(y(n))}"/><text class="ct-name" x="${W}" y="${r(y(n)) - 5}" text-anchor="end">${words}: ${count(n)}</text>`;
  const calls = [250, 500, 750, 1000]
    .map((n) => `<text x="${r(x(n))}" y="${BASE + 28}" text-anchor="${n === 1000 ? "end" : "middle"}">${count(n)}${n === 1000 ? " calls" : ""}</text>`)
    .join("");
  return `${ticks}
<path class="ct-all" d="M${X0} ${BASE}${outline}V${BASE}Z"/>
<rect class="ct-one" x="${r(from)}" y="${r(y(t.accepted))}" width="${r(wide)}" height="${r(BASE - y(t.accepted))}"/>
<path class="ct-mark" d="M${middle} ${BASE + 3}l5 8h-10z"/>
<line class="ct-base" x1="${X0}" x2="${W}" y1="${BASE}" y2="${BASE}"/>${calls}
${limit(MARKED, "IBT")}${limit(POINTED, "IBT, sealed")}`;
}

const many = (n: number, one: string) => `${count(n)} ${one}${n === 1 ? "" : "s"}`;

export function say(at: number): string {
  const t = TYPES[at];
  const name = t.type ? `<code>${esc(t.type)}</code>` : `type hash <code>${t.hash}</code>`;
  if (t.accepted === 0) return `<b>${many(t.calls, "call")}, no function accepted.</b> No function in Redis's own files has this type (${name}).`;
  const list = t.examples.map((f) => `<code>${esc(f)}</code>`).join(", ");
  const rest = t.accepted > t.examples.length ? `, and ${count(t.accepted - t.examples.length)} more` : "";
  const both = t.accepted === 1 ? (t.pointed ? "The program stores its address." : "The program never stores its address.") : `The program stores the address of ${t.pointed === t.accepted ? "all of them" : count(t.pointed)}.`;
  return `<b>${many(t.calls, "call")}, ${many(t.accepted, "function")} accepted.</b> ${name}: ${list}${rest}. ${both}`;
}

const plain = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
export const label = (at: number) => `Functions accepted at each of ${count(CALLS)} indirect calls, from most to fewest, on a logarithmic scale. Selected: ${plain(say(at))}`;
export const value = (at: number) => `${TYPES[at].type ?? TYPES[at].hash}, ${TYPES[at].accepted} functions`;

export function render(): string {
  return `<p class="ct-title">Functions accepted at each indirect call (logarithmic)</p>
<svg viewBox="0 0 ${W} ${H}" data-part="drawing" role="img" aria-label="${esc(label(FIRST))}">${drawing(FIRST)}</svg>
<label class="ct-pick"><span>Type of the call</span><input type="range" name="type" min="0" max="${TYPES.length - 1}" value="${FIRST}" aria-valuetext="${esc(value(FIRST))}" disabled></label>
<p class="ct-say" data-part="say" aria-live="polite">${say(FIRST)}</p>`;
}

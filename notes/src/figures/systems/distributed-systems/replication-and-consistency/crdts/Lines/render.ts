import { PHONES, type Phone } from "../Editors/model.ts";
import { BELOW, BLOCK, START, run, whole, type NameRule, type Row, type State, type Way } from "./model.ts";

const ROW = 30;
const GUTTER = 74;

/** The merged list, with a curve from each line to the one it hangs on. */
export function listHtml(list: Row[]): string {
  const y = (i: number) => (i + 1.5) * ROW;
  const arcs = list.flatMap((r, i) => {
    if (r.who === "0") return [];
    const [a, b] = [y(i), y(r.on)];
    const bulge = Math.min(GUTTER - 8, 14 + 9 * Math.abs(i - r.on)) * 1.3;
    const end = b + (a > b ? 5 : -5);
    return [`<g class="tl-${r.who.toLowerCase()}"><path fill="none" stroke="currentColor" stroke-width="2"${r.who === "Omar" ? ' stroke-dasharray="2 3"' : ""} d="M${GUTTER} ${a}C${GUTTER - bulge} ${a} ${GUTTER - bulge} ${end} ${GUTTER} ${end}"/><circle fill="currentColor" cx="${GUTTER}" cy="${a}" r="3"/></g>`];
  });
  const row = (cls: string, text: string) => `<li class="${cls}">${text}</li>`;
  return `<svg width="${GUTTER + 6}" height="${(list.length + 1) * ROW}" viewBox="0 0 ${GUTTER + 6} ${(list.length + 1) * ROW}" aria-hidden="true">${arcs.join("")}</svg>
  <ol>${row("tl-start", "start of the list")}${list.map((r) => row(r.who === "0" ? "" : `tl-${r.who.toLowerCase()}`, `<span>${r.text}</span>${r.who === "0" ? "" : `<small>${r.who}</small>`}`)).join("")}</ol>`;
}
export const verdict = (list: Row[]) => (whole(list) ? "Both headings still have their own lines under them." : "The two lists are mixed together.");

const order = (way: Way, i: number) => (way === "down" ? i + 1 : 3 - i);
export const typedHtml = (p: Phone, way: Way) => BLOCK[p].map((l, i) => `<li><span>${l}</span> <small>${["1st", "2nd", "3rd"][order(way, i) - 1]}</small></li>`).join("") + `<li class="tl-below">${BELOW}</li>`;

const pick = (name: string, options: Array<[string, string]>, now: string) => `<span class="tl-pick" role="radiogroup">${options.map(([v, words]) =>
  `<label><input type="radio" name="${name}" value="${v}"${v === now ? " checked" : ""} disabled><span>${words}</span></label>`).join("")}</span>`;

export function render(uid = "tl"): string {
  const s: State = START;
  const list = run(s);
  const own = (p: Phone) => `<div><b class="${p.toLowerCase()}-name">${p}</b> types, offline
    <ul data-part="own${p}">${typedHtml(p, s.way[p])}</ul>
    ${pick(`${uid}-${p}`, [["up", "bottom line first"], ["down", "heading first"]], s.way[p])}</div>`;
  const rules: Array<[NameRule, string]> = [["left", "its left neighbour"], ["either", "either neighbour"]];
  return `<div class="tl-own">${PHONES.map(own).join("")}</div>
  <div class="tl-rule">A character may name ${pick(`${uid}-rule`, rules, s.rule)}</div>
  <p class="tl-cap">The list both phones end up with. A curve, solid for Iris and dotted for Omar, leads from each line to what its first character names.</p>
  <div class="tl-list" data-part="list">${listHtml(list)}</div>
  <p class="tl-verdict" data-part="verdict" aria-live="polite">${verdict(list)}</p>`;
}

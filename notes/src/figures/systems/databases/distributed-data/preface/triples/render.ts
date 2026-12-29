// Markup for the triples: nine machines to switch off, and a small map of
// every way to lose three of them, filled where that destroys data.

import { GROUPS, MACHINES, PER_MACHINE, PIECES, PLACEMENTS, TRIPLES, helpers, hit, lost, perGroup, shared, type Placement } from "./model.ts";

export const START: { placement: Placement; off: number[] } = { placement: "any", off: [0, 1, 5] };

const LABEL: Record<Placement, string> = { any: "any three machines", row: "a row", rowcol: "a row or a column", line: "a row, a column or a diagonal" };

const names = (xs: number[]): string => {
  const n = xs.map((x) => MACHINES[x]);
  return n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n.at(-1)}`;
};
const pieces = (n: number): string => `${n} piece${n === 1 ? "" : "s"}`;
const are = (n: number): string => (n === 1 ? "is" : "are");

export function readout(p: Placement, off: number[]): string {
  if (!off.length) return `<b>All nine are running.</b> Each holds ${PER_MACHINE} of the ${PIECES} pieces.`;
  if (off.length === 1) {
    const h = helpers(p, off[0]).length;
    const each = PER_MACHINE / h;
    const share = Number.isInteger(each) ? each : `${Math.floor(each)} or ${Math.ceil(each)}`;
    return `<b>${names(off)} is off.</b> ${h} machines hold the other copies of its ${PER_MACHINE} pieces. To make new copies, read ${share} pieces from each.`;
  }
  const gone = lost(p, off);
  const thin = hit(p, off, 2);
  const rest = thin ? ` ${gone ? `${thin} more` : pieces(thin)} ${are(thin)} down to one copy.` : "";
  return `<b>${names(off)} are off. ${gone ? `${pieces(gone)} ${are(gone)} lost.` : "Nothing is lost."}</b>${rest}`;
}

export function score(p: Placement): string {
  return `<b>${GROUPS[p]} of the 84</b> ways to lose three machines destroy data, ${perGroup(p)} pieces each time. The average over all 84 is ${(GROUPS[p] * perGroup(p)) / 84} pieces.`;
}

/** What a machine's button says under its letter. */
export function status(p: Placement, off: number[], m: number): string {
  if (off.includes(m)) return "off";
  if (off.length !== 1) return "";
  const n = shared(p, m, off[0]);
  return n ? `shares ${n}` : "";
}

const COL = 12;
const at = (m: number, step: number): [number, number] => [(m % 3) * step, Math.floor(m / 3) * step];
/** Machine m as a small square in a map. */
const dot = (m: number): string => `M${at(m, 7).map((v) => v + 5).join(" ")}h5v5h-5z`;
const ALL = [...MACHINES].map((_, m) => dot(m)).join("");

export const mapLabel = (p: Placement, i: number): string => {
  const n = lost(p, TRIPLES[i]);
  return `${names(TRIPLES[i])} off: ${n ? `${n} pieces lost` : "nothing lost"}`;
};

export function render(): string {
  const { placement, off } = START;
  const options = PLACEMENTS.map((p) => `<label><input type="radio" name="placement" value="${p}"${p === placement ? " checked" : ""} disabled> ${LABEL[p]}</label>`).join("");
  const rack = [...MACHINES]
    .map((name, m) => {
      const [x, y] = at(m, 68);
      return `<g data-machine="${m}" role="button" aria-pressed="${off.includes(m)}" aria-label="Machine ${name}, switch off or on" transform="translate(${x + 1} ${y + 1})"><rect width="62" height="62" rx="5"/><text class="ct-name" x="31" y="29">${name}</text><text class="ct-status" x="31" y="47">${status(placement, off, m)}</text></g>`;
    })
    .join("");
  const maps = TRIPLES.map((t, i) => {
    const cls = [i < GROUPS[placement] ? "ct-fatal" : "", t.every((m) => off.includes(m)) ? "ct-now" : ""].filter(Boolean).join(" ");
    return `<g data-triple="${i}" class="${cls}" role="button" aria-label="${mapLabel(placement, i)}" transform="translate(${(i % COL) * 34 + 2} ${Math.floor(i / COL) * 34 + 2})"><rect class="ct-ring" x="-2" y="-2" width="33" height="33" rx="5"/><rect class="ct-tile" width="29" height="29" rx="3"/><path class="ct-on" d="${ALL}"/><path class="ct-off" d="${t.map(dot).join("")}"/></g>`;
  }).join("");
  return `<fieldset class="ct-rule"><legend>The three copies of a piece go on</legend><div class="ct-options">${options}</div></fieldset>
<div class="ct-body">
<div class="ct-left"><svg class="ct-rack" viewBox="0 0 200 200" role="group" aria-label="Nine machines">${rack}</svg><p class="ct-read" data-part="read" aria-live="polite">${readout(placement, off)}</p></div>
<div class="ct-right"><svg class="ct-maps" viewBox="0 0 407 237" preserveAspectRatio="xMinYMid" data-part="maps" role="group" aria-label="All 84 ways to lose three machines. Arrow keys move between them">${maps}</svg><p class="ct-score" data-part="score" aria-live="polite">${score(placement)}</p></div>
</div>`;
}

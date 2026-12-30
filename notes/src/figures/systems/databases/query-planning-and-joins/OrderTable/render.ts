// Markup: one row for every way to make a set, drawn as two blocks under the
// four tables. The row kept for each set is ringed. Below, how many rows the
// plan for all four produces, estimated and actual.

import { count } from "#lib/format.ts";
import { CHAIN, SETS, SIZE, cheapest, cost, splits, steps, type Picks, type Sizes } from "./model.ts";

export const TABLE: Record<string, string> = { C: "customers", O: "orders", L: "lines", P: "phones" };
const GROUPS = [
  { size: 2, title: "Two tables" },
  { size: 3, title: "Three tables" },
  { size: 4, title: "All four" },
];

export interface State { picks: Picks; by: Sizes }
export const opening = (): State => ({ picks: cheapest("guess"), by: "guess" });

const words = (set: string) => [...set].map((c) => TABLE[c]).join(" and ");
const block = (part: string) => {
  const at = CHAIN.indexOf(part[0]);
  return `<span class="ot-block" style="grid-column:${at + 1}/span ${part.length}">${[...part].map((c) => `<span>${TABLE[c]}</span>`).join("")}</span>`;
};

function rowHtml(set: string, left: string, right: string, s: State, live: boolean): string {
  const mine = { ...s.picks, [set]: left.length };
  const total = cost(set, mine, s.by);
  const before = total - SIZE[set][s.by];
  const kept = s.picks[set] === left.length;
  const only = set.length === 2;
  const sum = before ? `<small>${count(before)} + ${count(SIZE[set][s.by])}</small>` : "";
  const inside = `<span class="ot-chain" aria-hidden="true">${block(left)}${block(right)}</span><span class="ot-sum">${sum}<b>${count(total)}</b></span>`;
  const name = `Join ${words(left)} with ${words(right)}: ${count(total)} rows produced`;
  if (only) return `<div class="ot-row ot-only" role="img" aria-label="${name}">${inside}</div>`;
  return `<button type="button" class="ot-row" aria-pressed="${kept}" aria-label="${name}" data-set="${set}" data-cut="${left.length}"${live ? "" : " disabled"}>${inside}</button>`;
}

export function rowsHtml(s: State, live: boolean): string {
  return GROUPS.map(
    (g) =>
      `<div class="ot-group"><p><span>${g.title}</span><span>rows produced</span></p>${SETS.filter((x) => x.length === g.size)
        .map((set) => `<div class="ot-set">${splits(set).map((c) => rowHtml(set, c.left, c.right, s, live)).join("")}</div>`)
        .join("")}</div>`,
  ).join("");
}

/** One width for every plan: the most rows any of the five can make. */
const MOST = 3_979_333;

export function resultHtml(s: State): string {
  const expected = cost(CHAIN, s.picks, "guess");
  const made = cost(CHAIN, s.picks, "true");
  const first = steps(CHAIN, s.picks)[0];
  const bar = (cls: string, n: number, label: string) =>
    `<div class="ot-bar ${cls}"><span>${label} <b>${count(n)}</b></span><i style="width:${((n / MOST) * 100).toFixed(2)}%"></i></div>`;
  return `<p>The selected plan for all four tables starts by joining ${words(first)}.</p>${bar("ot-guess", expected, "Estimated rows produced:")}${bar("ot-true", made, "Actual rows produced:")}`;
}

export function render(): string {
  const s = opening();
  return `<fieldset class="ot-by"><legend>Row counts from</legend><label><input type="radio" name="by" value="guess" checked disabled><span>the planner's estimates</span></label><label><input type="radio" name="by" value="true" disabled><span>actual counts</span></label></fieldset>
<div class="ot-rows" data-part="rows" data-by="guess">${rowsHtml(s, false)}</div>
<div class="ot-result" data-part="result" aria-live="polite">${resultHtml(s)}</div>`;
}

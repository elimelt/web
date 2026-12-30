// Markup for the two lists that slide over each other, and the curve that
// shows how well each total predicts their overlap.

import { count } from "#lib/format.ts";
import { FIRST, SECOND, estimate, found, likelihood } from "./model.ts";

export const START = 6;
/** Totals drawn, from the left edge to the right. */
const LEFT = 10;
const RIGHT = 160;
const WIDTH = RIGHT - LEFT;

const pct = (total: number): number => ((total - LEFT) / WIDTH) * 100;

/** Columns of one unit, centred on each total from a to b. */
function columns(both: number, a: number, b: number): string {
  if (a > b) return "";
  let d = `M${a - 0.5 - LEFT} 100`;
  for (let n = a; n <= b; n++) d += `V${(100 - likelihood(n, both) * 100).toFixed(2)}H${n + 0.5 - LEFT}`;
  return `${d}V100Z`;
}

export interface View {
  all: string;
  inside: string;
  barLeft: number;
  barWidth: number;
  open: boolean;
  low: string;
  high: string;
  peak: number;
  peakTop: number;
  peakText: string;
  found: string;
  best: string;
  unseen: string;
  shift: number;
}

const list = (best: number[]): string => best.map(count).join(" and ");

export function view(both: number): View {
  const e = estimate(both);
  const seen = found(both);
  const right = Math.min(e.high, RIGHT);
  const last = e.best.at(-1);
  const middle = last === undefined ? RIGHT : (e.best[0] + last) / 2;
  const missing = e.best.map((n) => n - seen);
  return {
    all: columns(both, seen, RIGHT),
    inside: columns(both, e.low, right),
    barLeft: pct(e.low - 0.5),
    barWidth: pct(Math.min(right + 0.5, RIGHT)) - pct(e.low - 0.5),
    open: e.high > RIGHT,
    low: `${e.low}`,
    high: e.high === Infinity ? "no end" : count(e.high),
    peak: pct(middle),
    peakTop: (1 - likelihood(last ?? RIGHT, both)) * 100,
    peakText: last === undefined ? "rises towards 1" : e.best.join(", "),
    found: `${seen}`,
    best: last === undefined ? "none" : list(e.best),
    unseen: last === undefined ? `${e.low - seen} or more` : `${missing.join(" or ")} (${e.low - seen} to ${count(e.high - seen)})`,
    shift: ((FIRST - both) / (FIRST + SECOND)) * 100,
  };
}

const cells = (n: number): string => "<i></i>".repeat(n);

export function render(): string {
  const v = view(START);
  const ticks = [20, 40, 60, 80, 100, 120, 140].map((n) => `<span style="left:${pct(n)}%">${n}</span>`).join("");
  return `<div class="mo-lists" data-part="lists" data-both="${START}" aria-hidden="true">
<span>First list, ${FIRST}</span><div class="mo-row"><div class="mo-first">${cells(FIRST)}</div></div>
<span>Second list, ${SECOND}</span><div class="mo-row"><div class="mo-second" data-part="second" style="left:${v.shift}%">${cells(SECOND)}</div></div>
</div>
<label class="mo-control"><span>On both lists <output name="bothText">${START}</output></span><input type="range" name="both" min="0" max="${FIRST}" step="1" value="${START}" disabled></label>
<p class="mo-axis">Chance of this overlap if there are that many bugs in all</p>
<div class="mo-plot" role="img" aria-label="The likelihood of each total number of bugs from ${LEFT} to ${RIGHT}">
<svg viewBox="0 0 ${WIDTH} 100" preserveAspectRatio="none" aria-hidden="true"><path class="mo-all" fill="currentColor" fill-opacity="0.3" data-part="all" d="${v.all}"/><path class="mo-inside" fill="currentColor" data-part="inside" d="${v.inside}"/></svg>
<i class="mo-line" style="top:0"></i><i class="mo-line" style="top:50%"></i><b class="mo-y" style="top:0">1</b><b class="mo-y" style="top:50%">0.5</b>
<span class="mo-peak" data-part="peak" style="left:${v.peak}%;top:${v.peakTop}%">${v.peakText}</span>
</div>
<div class="mo-ticks" aria-hidden="true">${ticks}</div>
<div class="mo-range" aria-hidden="true"><i data-part="bar" style="left:${v.barLeft}%;width:${v.barWidth}%"></i><span data-part="ends" style="left:${v.barLeft}%">${v.low} to ${v.high}</span></div>
<p class="mo-key"><i></i>totals that predict this overlap at least 1/7 as well as the best</p>
<dl class="mo-result" aria-live="polite"><div><dt>Found</dt><dd data-part="found">${v.found}</dd></div><div><dt>Best total</dt><dd data-part="best">${v.best}</dd></div><div><dt>Never found</dt><dd data-part="unseen">${v.unseen}</dd></div></dl>`;
}

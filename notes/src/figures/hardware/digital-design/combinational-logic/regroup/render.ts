// Chain, pairs, every column: three still drawings on one scale.

import { COLUMNS, joins, reach, rounds, type Order } from "./model.ts";

const STEP = 26;
const DROP = 30;
const x = (c: number): number => 14 + (COLUMNS - 1 - c) * STEP;
const y = (r: number): number => 14 + r * DROP;

const TITLES: Record<Order, string> = { chain: "One after another", pairs: "In pairs", every: "In pairs, for every column" };

export function panel(order: Order): string {
  const js = joins(order);
  const last = new Array<number>(COLUMNS).fill(0);
  let lines = "";
  let nodes = "";
  const node = (c: number, r: number, known: boolean) => {
    nodes += `<circle${known ? ' class="known"' : ""} cx="${x(c)}" cy="${y(r)}" r="5.5"/>`;
  };
  for (let c = 0; c < COLUMNS; c++) node(c, 0, c === 0);
  for (let r = 1; r <= rounds(js); r++) {
    const now = js.filter((j) => j.round === r);
    const low = reach(js.filter((j) => j.round <= r));
    for (const j of now) lines += `<path d="M${x(j.hi)} ${y(last[j.hi])}V${y(r)}M${x(j.lo)} ${y(last[j.lo])}L${x(j.hi)} ${y(r)}"/>`;
    for (const j of now) {
      last[j.hi] = r;
      node(j.hi, r, low[j.hi] === 0);
    }
  }
  const done = reach(js).filter((l) => l === 0).length;
  return `<div class="rg-panel"><p><b>${TITLES[order]}</b><br>${js.length} joins, ${rounds(js)} rounds<br>${done === COLUMNS ? "all 8" : `${done} of the 8`} carries</p><svg viewBox="0 0 ${28 + (COLUMNS - 1) * STEP} ${y(COLUMNS - 1) + 14}" aria-hidden="true">${lines}${nodes}</svg></div>`;
}

export const render = (): string => `<div class="rg-panels">${(["chain", "pairs", "every"] as Order[]).map(panel).join("")}</div><p class="rg-key">Each dot is a block of columns, joined from the two above it. A filled dot reaches down to column 0, so that column’s carry is known.</p>`;

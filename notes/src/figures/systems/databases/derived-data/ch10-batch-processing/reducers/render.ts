// Markup for the reducers: a bar for each, made of the airlines it receives.

import { count, esc } from "#lib/format.ts";
import { FLIGHTS, KEYS, largestFirst, loads, NAMES, pigPlan, R, rows, TOTAL, type Plan } from "./model.ts";
import { hashPlan } from "./model.ts";

export const EVEN = (TOTAL + KEYS.length) / R;
/** The hash plan's longest bar nearly fills the width; only a worse plan rescales. */
const FULL = 168000;
export const PLANS: Record<string, () => Plan> = { hash: () => hashPlan(), largest: () => largestFirst(), pig: () => pigPlan() };

export interface Pick {
  key: string;
  i: number;
}

export function barsHtml(plan: Plan, pick: Pick | null, live = true): string {
  const load = loads(plan);
  const max = Math.max(...load);
  const full = Math.max(FULL, max * 1.05);
  return rows(plan)
    .map((pieces, r) => {
      const bar = pieces
        .map((p) => {
          const on = pick?.key === p.key && pick.i === p.i;
          const cut = plan[p.key].length;
          const name = `${NAMES[p.key]}, ${count(p.flights)} flights${cut > 1 ? `, piece ${p.i + 1} of ${cut}` : ""}, on reducer ${r}`;
          const wide = p.flights / full;
          return `<button type="button" class="br-piece${FLIGHTS[p.key] > EVEN ? " br-big" : ""}${on ? " br-on" : ""}" data-key="${p.key}" data-i="${p.i}" aria-pressed="${on}" aria-label="${esc(name)}" title="${esc(name)}" style="width:${(wide * 100).toFixed(2)}%"${live ? "" : " disabled"}>${wide > 0.067 ? p.key : ""}</button>`;
        })
        .join("");
      return `<div class="br-row${load[r] === max ? " br-last" : ""}" data-r="${r}"><span class="br-name">${r}</span><span class="br-bar" style="--even:${((EVEN / full) * 100).toFixed(2)}%">${bar}</span><span class="br-n">${count(load[r])}</span></div>`;
    })
    .join("");
}

export function sayHtml(plan: Plan): string {
  const max = Math.max(...loads(plan));
  const cuts = KEYS.reduce((a, k) => a + plan[k].length - 1, 0);
  const best = cuts === 0 && max === FLIGHTS.UA + 1;
  return `The job waits for <b>${count(max)}</b> records, ${(max / EVEN).toFixed(2)} times an even share.${best ? " Nothing better is possible with every airline whole." : ""}${cuts ? ` ${cuts === 1 ? "One airline row is" : `${cuts} airline rows are`} sent once more.` : ""}`;
}

export function toolsHtml(plan: Plan, pick: Pick | null): string {
  const cut = pick && plan[pick.key].length > 1;
  return (
    `<span class="br-pick">${pick ? `<b>${NAMES[pick.key]}</b>, ${count(FLIGHTS[pick.key])} flights` : "Press an airline, then a reducer."}</span>` +
    `<button type="button" name="cut"${pick && plan[pick.key].length < R ? "" : " disabled"}>Cut it into ${pick ? plan[pick.key].length + 1 : 2}</button>` +
    `<button type="button" name="whole"${cut ? "" : " disabled"}>Whole again</button>` +
    `<button type="button" name="hash">Back to the hash</button>`
  );
}

export function render(): string {
  const plan = hashPlan();
  return `<div class="br-top"><span>Reducer</span><span class="br-key">an even share, ${count(EVEN)}</span><span>Records</span></div><div class="br-bars" data-part="bars">${barsHtml(plan, null, false)}</div>
<div class="br-tools" data-part="tools">${toolsHtml(plan, null).replace('name="hash"', 'name="hash" disabled')}</div>
<p class="br-say" data-part="say" aria-live="polite">${sayHtml(plan)}</p>`;
}

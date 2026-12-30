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

/** Whether a label of so many letters fits in this share of the row, on a wide page and on a phone. */
const fits = (letters: number, share: number): [boolean, boolean] => [share > letters * 0.0105 + 0.015, share > letters * 0.03 + 0.02];

const either = (wide: string, phone: string): string => (wide === phone ? (wide && `<span class="br-tag">${wide}</span>`) : `<span class="br-tag br-wide">${wide}</span><span class="br-tag br-phone">${phone}</span>`);

/** On the piece: the name where it fits, else the airline's code, else nothing. */
const label = (key: string, share: number): string => {
  const [wide, phone] = [0, 1].map((i) => (fits(NAMES[key].length, share)[i] ? NAMES[key] : fits(key.length, share)[i] ? key : ""));
  return either(wide, phone);
};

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
          return `<button type="button" class="br-piece${FLIGHTS[p.key] > EVEN ? " br-big" : ""}${on ? " br-on" : ""}" data-key="${p.key}" data-i="${p.i}" aria-pressed="${on}" aria-label="${esc(name)}" title="${esc(name)}" style="width:${(wide * 100).toFixed(2)}%"${live ? "" : " disabled"}>${label(p.key, wide)}</button>`;
        })
        .join("");
      // Pieces too thin for a label are named after the bar, where there is room. Pressing the name picks the piece.
      const names = pieces.map((p) => {
        const [wide, phone] = fits(p.key.length, p.flights / full);
        return phone ? "" : `<span data-key="${p.key}" data-i="${p.i}">${either(wide ? "" : NAMES[p.key], p.key)}</span>`;
      });
      const rest = load[r] / full < 0.6 && names.some(Boolean) ? `<span class="br-rest" aria-hidden="true">${names.join("")}</span>` : "";
      return `<div class="br-row${load[r] === max ? " br-last" : ""}" data-r="${r}"><span class="br-name">${r}</span><span class="br-bar" style="--even:${((EVEN / full) * 100).toFixed(2)}%">${bar}${rest}</span><span class="br-n">${count(load[r])}</span></div>`;
    })
    .join("");
}

export function sayHtml(plan: Plan): string {
  const max = Math.max(...loads(plan));
  const cuts = KEYS.reduce((a, k) => a + plan[k].length - 1, 0);
  const best = cuts === 0 && max === FLIGHTS.UA + 1;
  return `The largest reducer receives <b>${count(max)}</b> records, ${(max / EVEN).toFixed(2)} times an even share.${best ? " This is the minimum if no airline is split." : ""}${cuts ? ` ${cuts === 1 ? "One extra copy of an airline row is" : `${cuts} extra copies of airline rows are`} sent.` : ""}`;
}

export function toolsHtml(plan: Plan, pick: Pick | null): string {
  const cut = pick && plan[pick.key].length > 1;
  return (
    `<span class="br-pick">${pick ? `<b>${NAMES[pick.key]}</b>, ${count(FLIGHTS[pick.key])} flights. Press the reducer to move it to.` : "To move an airline, press it and then a reducer."}</span>` +
    `<button type="button" name="cut"${pick && plan[pick.key].length < R ? "" : " disabled"}>Split into ${pick ? plan[pick.key].length + 1 : 2}</button>` +
    `<button type="button" name="whole"${cut ? "" : " disabled"}>Merge pieces</button>` +
    `<button type="button" name="hash">Reset to the hash</button>`
  );
}

export function render(): string {
  const plan = hashPlan();
  return `<div class="br-top"><span>Reducer</span><span class="br-key">an even share, ${count(EVEN)}</span><span>Records</span></div><div class="br-bars" data-part="bars">${barsHtml(plan, null, false)}</div>
<p class="br-legend"><i></i>an airline larger than an even share</p>
<div class="br-tools" data-part="tools">${toolsHtml(plan, null).replace('name="hash"', 'name="hash" disabled')}</div>
<p class="br-say" data-part="say" aria-live="polite">${sayHtml(plan)}</p>`;
}

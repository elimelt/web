// Markup for the two questions: a text box with the kernel's own lines, and
// for every zone eleven columns, one per request size.

import { esc } from "#lib/format.ts";
import { MACHINES } from "./machines.ts";
import { ask, freePages, ORDERS, parse, usable, type Zone } from "./model.ts";

const short = (order: number): string => (order < 8 ? `${4 << order}K` : `${1 << (order - 8)}M`);
export const size = (order: number): string => (order < 8 ? `${4 << order} KB` : `${1 << (order - 8)} MB`);
const mb = (pages: number): string => {
  const m = pages / 256;
  return `${m >= 10 || m === 0 ? Math.round(m).toLocaleString("en-US") : m.toFixed(1)} MB`;
};
const SAYS = { yes: "served", few: "too few pages", none: "no block" };

/** Neighbouring sizes as a range: "4 KB to 1 MB". */
function ranges(orders: number[]): string {
  const runs: number[][] = [];
  for (const o of orders) {
    const last = runs.at(-1);
    if (last && last[1] === o - 1) last[1] = o;
    else runs.push([o, o]);
  }
  return runs.map(([a, b]) => (a === b ? size(a) : `${size(a)} to ${size(b)}`)).join(" and ");
}

/** Ordinary requests try the highest zone first. */
export function verdict(zones: Zone[]): string {
  if (!zones.length) return "Paste at least one line of <code>/proc/buddyinfo</code>.";
  const from = zones.toReversed();
  const orders = Array.from({ length: ORDERS }, (_, o) => o);
  const served = new Map<string, number[]>();
  const refused: number[] = [];
  for (const o of orders) {
    const z = from.find((z) => ask(z, o) === "yes");
    if (z) served.set(z.name, [...(served.get(z.name) ?? []), o]);
    else refused.push(o);
  }
  const parts = [...served].map(([name, os]) => `${ranges(os)} from ${esc(name)}`);
  const yes = parts.length ? `Served: ${parts.join(", ")}.` : "";
  const no = refused.length ? ` <b class="tq-no">Nothing for ${ranges(refused)}.</b>` : "";
  return `${yes}${no}`.trim();
}

function zoneHtml(z: Zone): string {
  const keep = z.min + z.reserve;
  const cells = Array.from({ length: ORDERS }, (_, o) => {
    const answer = ask(z, o);
    const share = usable(z, o);
    const says = `${size(o)}: ${SAYS[answer]}, ${Math.round(share * 100)}% of the free memory is in blocks this large`;
    return `<li class="tq-${answer}" aria-label="${says}" title="${says}"><div><i style="height:${(share * 100).toFixed(1)}%"></i></div><span>${short(o)}</span></li>`;
  }).join("");
  return `<div class="tq-zone"><p><b>${esc(z.name)}</b><span>${mb(freePages(z))} free</span><span>${keep ? `${mb(keep)} must stay` : "no floor given"}</span></p><ol>${cells}</ol></div>`;
}

export const zonesHtml = (text: string): string => parse(text).toReversed().map(zoneHtml).join("");

export function render(): string {
  const text = MACHINES.busy;
  return `<div data-part="zones">${zonesHtml(text)}</div>
<p class="tq-key"><span><i class="tq-k-yes"></i>free memory in blocks of at least this size</span><span><i class="tq-k-none"></i>no block</span><span><i class="tq-k-few"></i>too few pages</span></p>
<p class="tq-verdict" data-part="verdict" aria-live="polite">${verdict(parse(text))}</p>
<label class="tq-in"><span>From your machine: <code>cat /proc/buddyinfo; grep -Ew 'zone|min|protection' /proc/zoneinfo</code></span>
<textarea name="text" rows="6" spellcheck="false" autocomplete="off" wrap="off" disabled>${esc(text)}</textarea></label>`;
}

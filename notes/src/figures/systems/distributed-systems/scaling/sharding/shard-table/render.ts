// Five columns of shards, each as tall as its share of the requests. The same
// scale in every state, so a column grows downward as shards are added.

import { count } from "#lib/format.ts";
import { BY_COUNT, EVEN, FEWEST, KEYS, REQUESTS, SERVERS, SHARDS, hand, home } from "./model.ts";

/** Rem per share of all requests; the smallest shard, 1.5%, stays 1.35rem tall. */
const SCALE = 90;
const pct = (x: number, digits = 1): string => (x * 100).toFixed(digits);

export function columnsHtml(taken: Set<number>, live: boolean): string {
  const o = hand(taken);
  return SERVERS.map((name, i) => {
    const load = o.loads[i] / EVEN;
    const items = o.columns[i]
      .map((s) => {
        const share = SHARDS[s].requests / REQUESTS;
        const mine = taken.has(s);
        const label = `Shard ${s} on ${name}: ${pct(share)}% of the requests. ${mine ? `Give it back to ${SERVERS[home(s)]}` : "Hand it to E"}`;
        return `<button type="button" class="st-shard${mine ? " st-copied" : ""}" data-shard="${s}" style="height:${(share * SCALE).toFixed(3)}rem" aria-label="${label}"${live ? "" : " disabled"}>${s}</button>`;
      })
      .join("");
    return `<div class="st-col${i === o.busiest ? " st-busiest" : ""}"><p><b>${name}</b> <span>${load.toFixed(2)}×</span></p><div class="st-stack">${items}</div></div>`;
  }).join("");
}

export function scoreHtml(taken: Set<number>): string {
  const o = hand(taken);
  const top = o.loads[o.busiest] / EVEN;
  const done = top <= 1.05;
  const end = done && taken.size === FEWEST.length ? ` <span class="st-done">No three shards get every server within 1.05×.</span>` : "";
  return `E took <b>${taken.size}</b> ${taken.size === 1 ? "shard" : "shards"}, <b>${count(o.copied)}</b> keys copied (${pct(o.copied / KEYS, 0)}%). Busiest: <b>${SERVERS[o.busiest]}</b>, with <b>${top.toFixed(2)}×</b> an even share of the requests.${end}`;
}

export function render(): string {
  const start = new Set(BY_COUNT);
  return `<div class="st-box"><div class="st-cols" data-part="cols">${columnsHtml(start, false)}</div><i class="st-even" style="top:${2 + SCALE / SERVERS.length}rem"></i></div>
<p class="st-score" data-part="score" aria-live="polite">${scoreHtml(start)}</p>
<p class="st-key">A block is a shard, as tall as its share of the requests. <span class="st-swatch">copied to E</span> The line marks an even share.</p>`;
}

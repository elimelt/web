// Markup for the piles: 100 servers as columns, once with requests that go
// anywhere and once with requests that look at two servers first.

import { count } from "#lib/format.ts";
import { MOST, SERVERS, counts, join } from "./model.ts";

/** Seeds whose fullest and idle servers are the usual ones at both ends of the slider. */
export const RUNS = [
  { looks: 1, seed: 372, name: "a random server" },
  { looks: 2, seed: 9, name: "the emptier of two random servers" },
];
export const START = MOST;
const STEP = 100;
const joined = RUNS.map((r) => join(r.looks, r.seed));

const COL = 3.4;
const UNIT = 5.6;
const TOP = 20; // requests that fit above the base line

export const summary = (i: number, sent: number) => {
  const held = counts(joined[i], sent);
  return { most: Math.max(...held), least: Math.min(...held), idle: held.filter((x) => !x).length };
};

export function skyline(i: number, sent: number): string {
  const held = counts(joined[i], sent);
  const base = TOP * UNIT + 2;
  const fair = base - (sent / SERVERS) * UNIT;
  const most = Math.max(...held);
  const columns = held.map((h, s) => (h ? `<path class="${h === most ? "pl-most" : ""}" d="M${(s * COL + COL / 2).toFixed(1)} ${base}v${(-h * UNIT).toFixed(1)}"/>` : "")).join("");
  return `<svg viewBox="0 0 ${SERVERS * COL} ${base + 3}" role="img" aria-label="Requests at each of ${SERVERS} servers"><g class="pl-held">${columns}</g><path class="pl-base" d="M0 ${base + 0.5}h${SERVERS * COL}"/><path class="pl-fair" d="M0 ${fair.toFixed(1)}h${SERVERS * COL}"/></svg>`;
}

export function caption(i: number, sent: number): string {
  const { most, least, idle } = summary(i, sent);
  return `<i class="pl-chip"></i>Fullest <b>${most}</b>, ${idle ? `<b>${idle}</b> idle` : `emptiest <b>${least}</b>`}`;
}

export function render(): string {
  const panels = RUNS.map(
    (r, i) => `<div class="pl-panel pl-${r.looks}"><p class="pl-head"><span>Each goes to ${r.name}</span><span data-part="caption${i}">${caption(i, START)}</span></p><div data-part="sky${i}">${skyline(i, START)}</div></div>`,
  ).join("");
  return `<div class="pl-panels">${panels}</div>
<label class="pl-send"><span><b data-part="sent">${count(START)}</b> requests sent, an even share is <span data-part="fair">${START / SERVERS}</span> <i class="pl-dash"></i></span><input type="range" name="many" min="${STEP}" max="${MOST}" step="${STEP}" value="${START}" aria-label="Requests sent" disabled></label>`;
}

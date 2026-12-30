// Markup for the hands: a line of positions with a key and a query on it, and
// four of the head's 64 pairs drawn as hands on a dial.

import { count } from "#lib/format.ts";
import { HALF, LAST, OPENING, SHOWN, match, period, theta, type State } from "./model.ts";

const R = 44;
const xy = (angle: number, r = R): string => `${(50 + r * Math.sin(angle)).toFixed(2)} ${(50 - r * Math.cos(angle)).toFixed(2)}`;

export const turnsIn = (j: number): string => {
  const p = period(j);
  return p < 10 ? p.toFixed(1) : p < 1e6 ? count(Math.round(p)) : `${(p / 1e6).toFixed(1)} million`;
};

/** The smaller angle between the two hands of pair j, in degrees. */
export const apart = (j: number, s: State): number => {
  const turns = ((s.query - s.key) * theta(j)) / (2 * Math.PI);
  return Math.abs(turns - Math.round(turns)) * 360;
};
const degrees = (x: number): string => (x === 0 ? "0" : x < 0.1 ? "&lt;0.1" : x < 10 ? x.toFixed(1) : `${Math.round(x)}`);

function dial(j: number, s: State): string {
  const k = s.key * theta(j);
  const q = s.query * theta(j);
  const between = ((q - k) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  // The smaller of the two angles between the hands is the one that counts.
  // Under half a degree there is nothing to shade.
  const [from, to] = between <= Math.PI ? [k, k + between] : [q, q + 2 * Math.PI - between];
  const wedge = to - from < 0.01 ? "" : `<path class="rh-wedge" d="M50 50L${xy(from, 30)}A30 30 0 0 1 ${xy(to, 30)}z"/>`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="rh-rim" cx="50" cy="50" r="48"/>${wedge}<path class="rh-k" d="M50 50L${xy(k)}"/><path class="rh-q" d="M50 50L${xy(q)}"/></svg>`;
}

export const dials = (s: State): string =>
  SHOWN.map((j) => `<div class="rh-dial">${dial(j, s)}<span><i>j</i> = ${j}<br><b>${degrees(apart(j, s))}°</b> apart<br>a turn in<br>${turnsIn(j)} tokens</span></div>`).join("");

export const readout = (s: State): string =>
  `Distance <b>${s.query - s.key}</b>, score <b>${match(s.query - s.key).toFixed(2)}</b> <span class="rh-of">where 1 is all ${HALF} pairs of hands in line</span>`;

export const at = (p: number): string => `${((p / LAST) * 100).toFixed(3)}%`;

export function render(): string {
  const s = OPENING;
  const slider = (name: string, label: string, now: number) =>
    `role="slider" tabindex="0" data-move="${name}" aria-label="${label}" aria-valuemin="0" aria-valuemax="${LAST}" aria-valuenow="${now}"`;
  return [
    `<div class="rh-track" data-part="track" style="--k:${at(s.key)};--q:${at(s.query)}">`,
    `<div class="rh-line"></div><span class="rh-end">0</span><span class="rh-end rh-right">position ${LAST}</span>`,
    `<div class="rh-both" ${slider("both", "both positions", s.key)}><i></i></div>`,
    `<div class="rh-handle rh-key" ${slider("key", "position of the key", s.key)}><i></i><span>key <b data-part="key">${s.key}</b></span></div>`,
    `<div class="rh-handle rh-query" ${slider("query", "position of the query", s.query)}><i></i><span>query <b data-part="query">${s.query}</b></span></div>`,
    `</div>`,
    `<div class="rh-dials" data-part="dials">${dials(s)}</div>`,
    `<p class="rh-read" data-part="read">${readout(s)}</p>`,
    `<p class="rh-hint">Drag the key, the query, or the bar between them.</p>`,
  ].join("");
}

// Markup for the estimates of 200 samples: one dot per sample, placed by what
// it says divided by the truth, on one log scale for every state. runs.json
// comes from sampling-experiments/runs.py.

import data from "./runs.json" with { type: "json" };

export type Ticket = "plain" | "weighted";
export type Subset = "all" | "mobile" | "one";
export type Size = keyof typeof data;

export const SIZES = Object.keys(data) as Size[];
export const SUBSETS: Record<Subset, string> = { all: "all pages", mobile: "English mobile site", one: "records with one view" };

export const WIDTH = 640;
export const HEIGHT = 84;
const FROM = 0.08;
const TO = 50;
export const at = (share: number): number => (Math.log(share / FROM) / Math.log(TO / FROM)) * WIDTH;
const LEFT = (share: number): string => `${((at(share) / WIDTH) * 100).toFixed(2)}%`;

/** Sample r keeps its height in every state; only its estimate moves it. */
const height = (r: number): number => 6 + ((r * 0.6180339887) % 1) * (HEIGHT - 12);

export const cell = (k: Size, subset: Subset, ticket: Ticket) => data[k][subset][ticket];
export const dotsPath = (k: Size, subset: Subset, ticket: Ticket): string => cell(k, subset, ticket).runs.map((e, r) => `M${at(e).toFixed(1)} ${height(r).toFixed(1)}h.1`).join("");

const times = (e: number): string => (e < 1.995 ? e.toFixed(2) : e.toFixed(1));
export const rangeHtml = (k: Size, subset: Subset, ticket: Ticket): string => {
  const { low, high } = cell(k, subset, ticket);
  return `9 in 10 are <b>${times(low)}</b> to <b>${times(high)}</b> times the truth`;
};

const NAMES: Record<Ticket, string> = { plain: "<i>u</i>", weighted: "<i>u</i> / <i>w</i>" };

function row(k: Size, subset: Subset, ticket: Ticket, named: boolean): string {
  const { low, high } = cell(k, subset, ticket);
  return `<div class="sr-row"><p class="sr-head">${named ? `<span class="sr-ticket">ticket ${NAMES[ticket]}</span> ` : '<span class="sr-what">One dot per sample, 200 in all. The height has no meaning.</span> '}<span data-part="range-${ticket}">${rangeHtml(k, subset, ticket)}</span></p>
<div class="sr-plot"><svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" role="img" aria-label="200 estimates, nine in ten between ${times(low)} and ${times(high)} times the truth"><path class="sr-truth" d="M${at(1).toFixed(1)} 0V${HEIGHT}"/><path class="sr-dots" data-part="dots-${ticket}" d="${dotsPath(k, subset, ticket)}"/></svg></div></div>`;
}

export function render(live: boolean): string {
  const k: Size = "100";
  // The first figure of the note shows the total, so the live one opens on a part.
  const subset: Subset = live ? "mobile" : "all";
  const radios = (name: string, options: [string, string][], chosen: string) =>
    options.map(([value, words]) => `<label><input type="radio" name="${name}" value="${value}"${value === chosen ? " checked" : ""} disabled> ${words}</label>`).join("");
  const bar = live
    ? `<div class="sr-bar"><span role="radiogroup" aria-label="Views of">views of ${radios("subset", Object.entries(SUBSETS), subset)}</span><span role="radiogroup" aria-label="Records kept">from ${radios("k", SIZES.map((s) => [s, Number(s).toLocaleString("en-US")]), k)} records</span></div>`
    : "";
  const ticks = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].map((v) => `<span${v === 1 ? ' class="sr-one"' : v === 0.2 || v === 20 ? ' class="sr-spare"' : ""} style="left:${LEFT(v)}">${v === 1 ? "truth" : `${v}×`}</span>`).join("");
  return `${bar}${row(k, subset, "plain", live)}${live ? row(k, subset, "weighted", true) : ""}
<div class="sr-ticks" aria-hidden="true">${ticks}</div>`;
}

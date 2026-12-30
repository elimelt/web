// Markup for the pipeline: the command line, whose stages can be struck out,
// and below it the text after each stage, with one key marked all the way.

import { esc } from "#lib/format.ts";
import { LOG } from "../flights.ts";
import { keyOf, run, type Setup } from "./model.ts";

export const FIELDS: Record<number, string> = { 3: "airline", 6: "from", 7: "to" };
const SHORT = ["awk", "sort", "uniq", "sort", "head"];
const STAGES = ["", "sort", "uniq -c", "sort -r -n", "head -n 5"];
export const START: Setup = { field: 7, out: [] };

const stage = (i: number): string =>
  `<span class="bp-pipe">| <button type="button" class="bp-stage" data-stage="${i}" aria-pressed="true" title="Take ${STAGES[i]} out, or put it back" disabled>${STAGES[i]}</button></span>`;

const classes = (hide: boolean, lit: boolean): string => (hide ? ' class="bp-rare"' : lit ? ' class="bp-lit"' : "");

const rare = (i: number, field: number): boolean => (i === 3 || i === 4 || i === 0) && i !== field - 1;

/** awk's name for each field, above its column of the log. */
const WIDTHS = [5, 5, 2, 4, 6, 3, 3];
const numbers = (field: number): string => WIDTHS.map((w, i) => `<span${classes(rare(i, field), false)}>${`$${i + 1}`.padEnd(w)} </span>`).join("");

/** The input, with the printed field marked. On a phone the fields nobody needs are left out. */
function input(field: number, lit: string): string {
  return LOG.map((l) => {
    const f = l.split(" ").map((w, i) => `<span${i === field - 1 ? ` data-key="${esc(w)}"` : ""}${classes(rare(i, field), i === field - 1 && w === lit)}>${esc(w)} </span>`);
    return `<div class="bp-line">${f.join("")}</div>`;
  }).join("");
}

function column(lines: string[], lit: string): string {
  return lines
    .map((l) => {
      const key = keyOf(l);
      const n = l.slice(0, -key.length);
      return `<div class="bp-line"><span data-key="${esc(key)}"${classes(false, key === lit)}>${esc(n + key)}</span></div>`;
    })
    .join("");
}

export function columnsHtml(s: Setup, lit: string): string {
  const text = run(LOG, s);
  const head = (name: string, off = false) => `<div class="bp-head${off ? " bp-off" : ""}">${name}</div>`;
  return (
    `<div class="bp-col bp-in"><div class="bp-head bp-line">${numbers(s.field)}</div>${input(s.field, lit)}</div>` +
    text.map((lines, i) => `<div class="bp-col${s.out.includes(i) ? " bp-gone" : ""}">${head(SHORT[i], s.out.includes(i))}${column(lines, lit)}</div>`).join("")
  );
}

/** The keys that can be followed. Pressing one in a column does the same. */
export const keysHtml = (s: Setup, lit: string): string =>
  [...new Set(run(LOG, { field: s.field, out: [2, 3, 4] })[1])].map((k) => `<option${k === lit ? " selected" : ""}>${esc(k)}</option>`).join("");

/** What the last column's first line says about the busiest key. */
export function sayHtml(s: Setup): string {
  const text = run(LOG, s);
  const right = run(LOG, { field: s.field, out: [] })[4][0];
  const got = text[4][0];
  if (got === right) return `The first line printed is <b>${esc(got)}</b>.`;
  return `The first line printed is <b>${esc(got)}</b>. With all five commands it is <b>${esc(right)}</b>.`;
}

export function render(): string {
  const options = Object.entries(FIELDS)
    .map(([f, name]) => `<option value="${f}"${f === "7" ? " selected" : ""}>$${f} ${name}</option>`)
    .join("");
  return `<div class="bp-command"><span class="bp-pipe">awk '{print <select name="field" aria-label="Field to print" disabled>${options}</select>}' flights.log</span> ${[1, 2, 3, 4].map(stage).join(" ")}</div>
<div class="bp-cols" data-part="cols">${columnsHtml(START, "ATL")}</div>
<p class="bp-say"><span data-part="say" aria-live="polite">${sayHtml(START)}</span> <label>Marked: <select name="lit" disabled>${keysHtml(START, "ATL")}</select></label></p>`;
}

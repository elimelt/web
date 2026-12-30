// Each column as a strip of shades, one shade per value, drawn from every
// 250th row. Beside them, where one month's rows lie, block by block.
import { COLUMNS, arrange, generate, type Column, type Outcome, type Table } from "./model.ts";

export const ROWS = 240;
const SHADES = 12;
/** The rows in the order of their order numbers, as they were loaded. */
export const LOADED: Column[] = [...COLUMNS];
/** An order that makes the table as small as it gets, by date first. */
export const OPENING: Column[] = ["l_shipdate", "l_linestatus", "l_returnflag", "l_shipinstruct", "l_shipmode", "l_quantity", "l_orderkey"];

const NAMES: Record<Column, [string, string]> = {
  l_orderkey: ["order", "order number"],
  l_shipdate: ["date", "ship date"],
  l_quantity: ["qty", "quantity"],
  l_shipmode: ["mode", "ship mode"],
  l_shipinstruct: ["deliver", "delivery instructions"],
  l_returnflag: ["return", "return flag"],
  l_linestatus: ["status", "line status"],
};

/** One path per shade; equal neighbours share a rectangle. */
export function strip(t: Table, c: Column, perm: Uint32Array): string {
  const top = Math.max(1, t.values[c].length - 1);
  const shade = (y: number) => Math.round((t.codes[c][perm[Math.floor(((y + 0.5) * t.rows) / ROWS)]] / top) * (SHADES - 1));
  const paths: string[] = Array(SHADES).fill("");
  for (let y = 0; y < ROWS; ) {
    const s = shade(y);
    let end = y + 1;
    while (end < ROWS && shade(end) === s) end++;
    paths[s] += `M0 ${y}h1v${end - y}h-1z`;
    y = end;
  }
  return paths.map((d, s) => (d ? `<path d="${d}" fill-opacity="${(0.1 + (0.9 * s) / (SHADES - 1)).toFixed(2)}"/>` : "")).join("");
}

export function ticks(o: Outcome): string {
  let d = "";
  for (let y = 0; y < ROWS; ) {
    if (!o.found.blocks[y]) {
      y++;
      continue;
    }
    let end = y + 1;
    while (end < ROWS && o.found.blocks[end]) end++;
    d += `M0 ${y}h1v${end - y}h-1z`;
    y = end;
  }
  return `<path d="${d}"/>`;
}

export const kb = (bytes: number): string => (bytes < 1000 ? "&lt;1" : String(Math.round(bytes / 1000)));

export function readout(o: Outcome): string {
  const plain = o.columns.reduce((a, c) => a + c.raw, 0);
  const { rows, read } = o.found;
  return `<span><b>${kb(o.bytes)} KB</b> in all, ${kb(plain)} without runs</span><span class="sc-month"><b>${read} of ${ROWS} blocks</b> hold the ${rows} rows of September 1994</span>`;
}

export const aria = (c: Column, rank: number): string => `Sort by ${NAMES[c][1]} first. Now sort key ${rank} of 7`;

export function render(): string {
  const t = generate();
  const o = arrange(t, OPENING, ROWS);
  const svg = (body: string, name: string, cls = "") => `<svg class="sc-strip${cls}" data-part="${name}" viewBox="0 0 1 ${ROWS}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;
  const columns = COLUMNS.map((c, i) => {
    const rank = OPENING.indexOf(c) + 1;
    return `<div class="sc-col"><button type="button" class="sc-head" data-column="${c}" aria-label="${aria(c, rank)}" disabled><span>${NAMES[c][0]}</span><small>${rank}</small></button>${svg(strip(t, c, o.perm), `strip-${c}`)}<span class="sc-size" data-part="size-${c}">${kb(o.columns[i].bytes)}</span></div>`;
  }).join("");
  return `<div class="sc-table">${columns}<div class="sc-col sc-query"><span class="sc-head"><span>Sept. 1994</span></span>${svg(ticks(o), "ticks", " sc-ticks")}<span class="sc-size">KB</span></div></div>
<div class="sc-out" data-part="out" aria-live="polite">${readout(o)}</div>
<p class="sc-note">60,105 order lines, generated. Each stripe is one row out of a block of 250, darker for later values. The number under a name is its place among the sort keys.</p>`;
}

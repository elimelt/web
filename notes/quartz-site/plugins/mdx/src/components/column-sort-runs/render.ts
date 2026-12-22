// The column sort-order figure's markup, shared by the build and the browser:
// one vertical strip per column in the reader's sort order, with its runs and
// encoded sizes beneath, and the table's totals.

import { analyse, bands, generate, type Column, type ColumnStats, type Table } from "./model";

export const DEFAULT_ORDER: Column[] = ["l_returnflag", "l_linestatus", "l_shipinstruct", "l_shipmode", "l_quantity", "l_shipdate", "l_orderkey"];
export const BUCKETS = 200;

const NAMES: Record<Column, [string, string]> = {
  l_orderkey: ["orderkey", "key"],
  l_shipdate: ["shipdate", "date"],
  l_quantity: ["quantity", "qty"],
  l_shipmode: ["shipmode", "mode"],
  l_shipinstruct: ["shipinstr", "instr"],
  l_returnflag: ["returnflag", "flag"],
  l_linestatus: ["linestatus", "stat"],
};
const OPACITY = [0.9, 0.42, 0.68, 0.22];

let table: Table | null = null;
export const data = (): Table => (table ??= generate());

const count = (n: number): string => (n < 10000 ? String(n) : `${(n / 1000).toFixed(n < 100000 ? 1 : 0)}k`);
const kb = (bytes: number): string => (bytes < 10000 ? (bytes / 1000).toFixed(bytes < 100 ? 2 : 1) : (bytes / 1000).toFixed(0));

function strip(s: ColumnStats, rows: number): string {
  const rects = bands(s, rows, BUCKETS)
    .map((b) =>
      b.code >= 0
        ? `<rect class="column-sort-runs-v" x="0" y="${b.y0}" width="10" height="${b.y1 - b.y0}" fill-opacity="${OPACITY[b.code % 4]}"/>`
        : `<rect class="column-sort-runs-mix" x="0" y="${b.y0}" width="10" height="${b.y1 - b.y0}" fill-opacity="${(0.15 + 0.7 * b.density).toFixed(2)}"/>`,
    )
    .join("");
  return `<svg class="column-sort-runs-strip" viewBox="0 0 10 ${BUCKETS}" preserveAspectRatio="none" aria-hidden="true">${rects}</svg>`;
}

export function grid(order: readonly Column[], dragging: Column | null = null): string {
  const t = data();
  const stats = analyse(t, order);
  const head = order
    .map((c, i) => {
      const s = stats[i];
      return `<button type="button" class="column-sort-runs-head${c === dragging ? " is-dragging" : ""}" name="col" value="${c}" disabled aria-label="${NAMES[c][0]}, sort priority ${i + 1} of ${order.length}, ${s.distinct} distinct values. Arrow keys move it."><span class="column-sort-runs-rank">${i + 1}</span><span class="column-sort-runs-long">${NAMES[c][0]}</span><span class="column-sort-runs-short">${NAMES[c][1]}</span><span class="column-sort-runs-card">${count(s.distinct)}<span class="column-sort-runs-long"> val.</span></span></button>`;
    })
    .join("");
  const row = (label: string, cell: (s: ColumnStats) => string, cls = "") =>
    `<span class="column-sort-runs-label">${label}</span>` + stats.map((s) => `<span class="column-sort-runs-num${cls}">${cell(s)}</span>`).join("");
  const best = (s: ColumnStats, which: "rle" | "bitmap") => (s[which] <= Math.min(s.rle, s.bitmap, s.raw) ? " is-best" : "");
  return (
    `<span class="column-sort-runs-label column-sort-runs-corner">sort key</span>${head}` +
    `<span class="column-sort-runs-label">rows in sorted order</span>${stats.map((s) => strip(s, t.rows)).join("")}` +
    row("runs", (s) => count(s.runs)) +
    row("codes, kB", (s) => kb(s.raw)) +
    `<span class="column-sort-runs-label">run-length, kB</span>` + stats.map((s) => `<span class="column-sort-runs-num${best(s, "rle")}">${kb(s.rle)}</span>`).join("") +
    `<span class="column-sort-runs-label">bitmaps, kB</span>` + stats.map((s) => `<span class="column-sort-runs-num${best(s, "bitmap")}">${kb(s.bitmap)}</span>`).join("")
  );
}

export function totals(order: readonly Column[]): string {
  const stats = analyse(data(), order);
  const sum = (f: (s: ColumnStats) => number) => stats.reduce((a, s) => a + f(s), 0);
  const raw = sum((s) => s.raw);
  const best = sum((s) => Math.min(s.raw, s.rle, s.bitmap));
  return `All seven columns: <b>${kb(sum((s) => s.rle))} kB</b> run-length encoded, <b>${kb(sum((s) => s.bitmap))} kB</b> as bitmaps, ${kb(raw)} kB as plain codes; ${kb(best)} kB taking the smallest of the three for each column (${((100 * best) / raw).toFixed(0)}% of the codes).`;
}

export function render(): string {
  const order = DEFAULT_ORDER;
  return `<figure class="column-sort-runs">
<div class="column-sort-runs-grid" data-part="grid" role="group" aria-label="Columns in sort-key order. Drag a header, or use the arrow keys on it, to change the sort order.">${grid(order)}</div>
<p class="column-sort-runs-total" data-part="total" aria-live="polite">${totals(order)}</p>
<figcaption>Drag a column header to change its place in the sort key. ${data().rows.toLocaleString("en-US")} rows of TPC-H lineitem (scale factor 0.01), generated from the specification's column distributions. Blue bands are runs of one value; gray marks stretches where runs are shorter than the strip can draw, more opaque for shorter runs. Run-length encoding stores a one- or two-byte code and a varint length per run; a bitmap per distinct value stores its alternating runs of zeros and ones as varints. The smallest encoding of each column is bold.</figcaption>
</figure>`;
}

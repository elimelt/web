// Markup for the range sharding figure. The build renders the whole figure
// for the default splits (four ranges with equal key counts, trace key ids),
// so the page shows a finished figure before any script runs; client.ts
// redraws the same parts from these functions as the reader drags splits.

import { esc } from "../../shared/format";
import {
  evenByKeys,
  HOTTEST,
  KEYS,
  MAX_RANGES,
  MIN_RANGES,
  NEW_KEYS,
  orderData,
  peak,
  ranges,
  TOTAL,
  type Order,
  type Range,
} from "./model";

export interface State {
  order: Order;
  splits: number[];
}

export const initialState = (order: Order = "trace"): State => ({ order, splits: evenByKeys(order, 4) });

// ---- Geometry, shared with the client for hit testing.

export const W = 640;
export const H = 232;
const LEFT = 6;
const RIGHT = 634;
const TAIL_W = 92;
const TOP = 30;
const BASE = 148;
const BAR_Y = 152;
const BAR_H = 16;
const KNOB_Y = 174;
/** A single key would be invisible at its true width; draw at least this share of the axis. */
const MIN_SHARE = 0.004;

/** x of each segment boundary 0..n, for the given order. */
export function boundaries(order: Order): number[] {
  const { segments, tail } = orderData(order);
  const right = tail.newKeys ? RIGHT - TAIL_W : RIGHT;
  const widths = segments.map((s) => Math.max(s.keys, KEYS * MIN_SHARE));
  const total = widths.reduce((a, b) => a + b, 0);
  const xs = [LEFT];
  for (const w of widths) xs.push(xs[xs.length - 1] + (w / total) * (right - LEFT));
  return xs;
}

/** The segment boundary nearest an x position, within 1..n-1. */
export function nearestBoundary(order: Order, x: number): number {
  const xs = boundaries(order);
  let best = 1;
  for (let i = 1; i < xs.length - 1; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
  return best;
}

const pct = (n: number, d = 1): string => `${((n / TOTAL) * 100).toFixed(d)}%`;
const int = (n: number): string => Math.round(n).toLocaleString("en-US");
const f = (n: number): string => n.toFixed(1);

const ORDER_LABEL: Record<Order, string> = {
  trace: "trace key ids",
  time: "first-request time",
};

export function svg(state: State, rs: Range[] = ranges(state.order, state.splits)): string {
  const { segments, tail } = orderData(state.order);
  const xs = boundaries(state.order);
  const ymax = Math.max(...segments.filter((s) => !s.hot).map((s) => s.req2)) * 1.08;
  const yOf = (v: number) => BASE - (Math.min(v, ymax) / ymax) * (BASE - TOP);
  const busiest = peak(rs).index;
  const parts: string[] = [];

  parts.push(`<text class="rsl-label" x="${LEFT}" y="12">Requests in the trace's second half, per key segment</text>`);

  // Range bands behind the columns and on the key bar.
  rs.forEach((r, i) => {
    const x0 = xs[r.from];
    const x1 = r.tail ? RIGHT : xs[r.to];
    const cls = `rsl-band${i === busiest ? " rsl-busiest" : i % 2 ? " rsl-odd" : ""}`;
    parts.push(`<rect class="${cls} rsl-backdrop" x="${f(x0)}" y="${TOP - 6}" width="${f(x1 - x0)}" height="${BASE - TOP + 6}"/>`);
    parts.push(`<rect class="${cls}" x="${f(x0)}" y="${BAR_Y}" width="${f(x1 - x0)}" height="${BAR_H}"/>`);
    if (x1 - x0 > 26) parts.push(`<text class="rsl-rname" x="${f((x0 + x1) / 2)}" y="${BAR_Y + 12}" text-anchor="middle">${i + 1}</text>`);
  });

  // Columns: requests to old keys, with requests to new keys stacked on top.
  let clippedLabel = "";
  segments.forEach((s, i) => {
    const x = xs[i] + 0.3;
    const w = Math.max(0.6, xs[i + 1] - xs[i] - 0.6);
    const yAll = yOf(s.req2);
    const yOld = yOf(s.req2 - s.newReq);
    parts.push(`<rect class="rsl-col${s.hot ? " rsl-hot" : ""}" x="${f(x)}" y="${f(yOld)}" width="${f(w)}" height="${f(BASE - yOld)}"/>`);
    if (s.newReq) parts.push(`<rect class="rsl-col rsl-new" x="${f(x)}" y="${f(yAll)}" width="${f(w)}" height="${f(yOld - yAll)}"/>`);
    if (s.req2 > ymax) {
      parts.push(`<path class="rsl-break" d="M${f(x - 2)} ${TOP + 5}l${f(w + 4)} -4M${f(x - 2)} ${TOP + 9}l${f(w + 4)} -4"/>`);
      if (s.req2 === HOTTEST) clippedLabel = `<text class="rsl-note" x="${f(x + w + 4)}" y="${TOP + 4}">hottest key: ${pct(s.req2)} alone</text>`;
    }
  });
  parts.push(clippedLabel);

  if (tail.newKeys) {
    const x0 = RIGHT - TAIL_W + 4;
    const y = yOf(tail.req2);
    parts.push(
      `<rect class="rsl-col rsl-new" x="${x0}" y="${f(y)}" width="${TAIL_W - 4}" height="${f(BASE - y)}"/>`,
      `<path class="rsl-break" d="M${x0 - 2} ${TOP + 5}l${TAIL_W} -4M${x0 - 2} ${TOP + 9}l${TAIL_W} -4"/>`,
      `<text class="rsl-tailnote" x="${RIGHT - TAIL_W / 2 + 2}" y="${TOP + 26}" text-anchor="middle">${int(tail.newKeys)}</text>`,
      `<text class="rsl-tailnote" x="${RIGHT - TAIL_W / 2 + 2}" y="${TOP + 40}" text-anchor="middle">new keys,</text>`,
      `<text class="rsl-tailnote" x="${RIGHT - TAIL_W / 2 + 2}" y="${TOP + 54}" text-anchor="middle">${pct(tail.req2)} of</text>`,
      `<text class="rsl-tailnote" x="${RIGHT - TAIL_W / 2 + 2}" y="${TOP + 68}" text-anchor="middle">requests</text>`,
    );
  }
  parts.push(`<line class="rsl-base" x1="${LEFT}" x2="${RIGHT}" y1="${BASE}" y2="${BASE}"/>`);
  // The bar itself takes a click to add a split.
  parts.push(`<rect class="rsl-hit" x="${LEFT}" y="${BAR_Y - 2}" width="${f(xs[xs.length - 1] - LEFT)}" height="${BAR_H + 4}"/>`);

  // Split handles.
  state.splits.forEach((b, k) => {
    const x = xs[b];
    const left = rs[k];
    const right = rs[k + 1];
    const label = `Split ${k + 1}, between range ${k + 1} (${pct(left.req2)} of requests) and range ${k + 2} (${pct(right.req2)})`;
    parts.push(
      `<g class="rsl-handle" data-k="${k}" tabindex="0" role="slider" aria-orientation="horizontal" aria-valuemin="1" aria-valuemax="${segments.length - 1}" aria-valuenow="${b}" aria-label="${esc(label)}" transform="translate(${f(x)} 0)">` +
        `<rect class="rsl-grab" x="-15" y="${TOP - 8}" width="30" height="${KNOB_Y + 32 - TOP}"/>` +
        `<line x1="0" x2="0" y1="${TOP - 8}" y2="${KNOB_Y}"/>` +
        `<rect class="rsl-knob" x="-8" y="${KNOB_Y}" width="16" height="22" rx="4"/>` +
        `<path class="rsl-grip" d="M-2.5 ${KNOB_Y + 6}v10M2.5 ${KNOB_Y + 6}v10"/>` +
        `</g>`,
    );
  });

  const lo = state.order === "time" ? "oldest key" : "lowest key";
  const hi = state.order === "time" ? "" : "highest key";
  parts.push(
    `<text class="rsl-axis" x="${LEFT}" y="${H - 6}">${lo}</text>`,
    `<text class="rsl-axis" x="${tail.newKeys ? RIGHT - TAIL_W : RIGHT}" y="${H - 6}" text-anchor="end">${hi}</text>`,
  );
  if (tail.newKeys) parts.push(`<text class="rsl-axis" x="${RIGHT}" y="${H - 6}" text-anchor="end">keys created later</text>`);

  return `<svg class="rsl-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Request load over the key space, with draggable range splits">${parts.join("")}</svg>`;
}

export function list(state: State, rs: Range[] = ranges(state.order, state.splits), disabled = false): string {
  const busiest = peak(rs).index;
  const dis = disabled ? " disabled" : "";
  const items = rs.map((r, i) => {
    const ratio = (r.req2 * rs.length) / TOTAL;
    const canSplit = r.to - r.from >= 2 && rs.length < MAX_RANGES;
    const extra = state.order === "time" && r.newKeys ? `<span class="rsl-new-keys">+ ${int(r.newKeys)} new keys</span>` : "";
    return (
      `<li class="rsl-range${i === busiest ? " rsl-is-busiest" : i % 2 ? " rsl-is-odd" : ""}">` +
      `<span class="rsl-rhead"><span class="rsl-swatch" aria-hidden="true"></span>Range ${i + 1}</span>` +
      `<span class="rsl-share">${pct(r.req2)}</span>` +
      `<span class="rsl-ratio">${ratio.toFixed(2)}× mean</span>` +
      `<button type="button" name="split" data-r="${i}"${canSplit ? dis : " disabled"} aria-label="Split range ${i + 1}">Split</button>` +
      `<span class="rsl-keys">${int(r.keys)} keys</span>` +
      extra +
      `</li>`
    );
  });
  return items.join("");
}

export function summary(state: State, rs: Range[] = ranges(state.order, state.splits)): string {
  const p = peak(rs);
  const hotShare = HOTTEST / TOTAL;
  const hotRange = rs.find((r) => r.hotReq === HOTTEST);
  let text = `Busiest: range ${p.index + 1}, ${p.ratio.toFixed(2)} times the mean of ${rs.length} ranges.`;
  if (hotRange) {
    text += ` The hottest key alone takes ${pct(HOTTEST)}, ${(hotShare * rs.length).toFixed(2)} times the mean, so no split can bring its range below that.`;
  }
  const last = rs[rs.length - 1];
  if (last.tail) text += ` All ${int(NEW_KEYS)} keys created in the second half sort after the last split.`;
  return text;
}

export function render(props: { order?: string } = {}): string {
  const order: Order = props.order === "time" ? "time" : "trace";
  const state = initialState(order);
  const rs = ranges(state.order, state.splits);
  const radio = (o: Order) =>
    `<label class="rsl-opt"><input type="radio" name="order" value="${o}"${o === order ? " checked" : ""} disabled> ${ORDER_LABEL[o]}</label>`;
  return (
    `<figure class="range-split-load" data-order="${order}">` +
    `<form class="rsl-controls" onsubmit="return false"><fieldset><legend>Keys sorted by</legend>${radio("trace")}${radio("time")}</fieldset></form>` +
    `<div class="rsl-plot" data-part="plot">${svg(state, rs)}</div>` +
    `<ol class="rsl-ranges" data-part="ranges">${list(state, rs, true)}</ol>` +
    `<div class="rsl-even"><span data-part="even">Place ${rs.length} ranges by</span>` +
    `<button type="button" name="even-keys" disabled>equal key counts</button>` +
    `<button type="button" name="even-load" disabled>equal first-half requests</button></div>` +
    `<p class="rsl-summary" data-part="summary" aria-live="polite">${esc(summary(state, rs))}</p>` +
    `<figcaption>Twitter cache trace, cluster 52: key order and split positions come from the first 500,000 requests, ` +
    `and the columns count the last 500,000 (blue: requests to keys first seen there). ` +
    `Drag a split, click the key bar to add one, or press Delete on a split to remove it; ${MIN_RANGES} to ${MAX_RANGES} ranges.</figcaption>` +
    `</figure>`
  );
}

// The five small pictures of the page: intervals as bars over one shared
// scale, with the answer of the printed code in blue. The answers come from
// examples.json, which test_intervals.py writes from that code.

import data from "../../../../../../../content/reference/cheatsheets/algorithms/intervals-experiments/examples.json" with { type: "json" };

export type Show = keyof typeof data;
interface Bar { s: number; e: number; on: boolean }
interface Row { bars: Bar[]; label: string }
export interface Picture { rows: Row[]; pins: { at: number; before: boolean }[]; words: string }

/** Every picture is this many hours wide, so a bar means the same in all. */
export const WIDE = 8;

const has = (list: number[][], x: number[]) => list.some((y) => y[0] === x[0] && y[1] === x[1]);
const one = ([s, e]: number[], on: boolean, label = ""): Row => ({ bars: [{ s, e, on }], label });
const name = ([s, e]: number[]) => `${s} to ${e}`;
const names = (xs: number[][]) => xs.map(name).join(", ");

export function picture(show: Show): Picture {
  if (show === "fit") {
    const { xs, kept } = data.fit;
    return {
      rows: xs.map((x) => one(x, has(kept, x), has(kept, x) ? "kept" : "")),
      pins: kept.map(([, e]) => ({ at: e, before: true })),
      words: `Of ${names(xs)}, the scan keeps ${names(kept)}. A dashed line just before the end of each kept one crosses all five.`,
    };
  }
  if (show === "rooms") {
    const { plan } = data.rooms;
    return {
      rows: plan.map((r, i) => ({ bars: r.map(([s, e]) => ({ s, e, on: true })), label: `room ${i + 1}` })),
      pins: [{ at: 2, before: false }],
      words: `${plan.map((r, i) => `Room ${i + 1}: ${names(r)}`).join(". ")}. A dashed line at 2 crosses all three rooms.`,
    };
  }
  if (show === "merge") {
    const { xs, merged } = data.merge;
    return {
      rows: [...xs.map((x) => one(x, false)), { bars: merged.map(([s, e]) => ({ s, e, on: true })), label: "merged" }],
      pins: [],
      words: `${names(xs)} merge into ${names(merged)}.`,
    };
  }
  if (show === "cover") {
    const { used } = data.cover;
    const xs = [...data.cover.xs].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return {
      rows: xs.map((x) => one(x, has(used, x), has(used, x) ? "used" : "")),
      pins: [],
      words: `Of ${names(xs)}, the scan uses ${names(used)} to cover 0 to 7.`,
    };
  }
  const { xs, taken } = data.value;
  return {
    rows: xs.map((x) => one(x, has(taken, x), `worth ${x[2]}${has(taken, x) ? ", taken" : ""}`)),
    pins: [],
    words: `${xs.map((x) => `${name(x)} worth ${x[2]}`).join(", ")}. The best choice is ${names(taken)}, worth 8.`,
  };
}

const pc = (t: number) => `${+((100 * t) / WIDE).toFixed(3)}%`;

export function render(show: Show): string {
  const { rows, pins, words } = picture(show);
  const row = ({ bars, label }: Row) =>
    `<div class="row">${bars.map((b) => `<i${b.on ? ' class="on"' : ""} style="left:${pc(b.s)};width:${pc(b.e - b.s)}"></i>`).join("")}` +
    (label ? `<span style="left:${pc(Math.max(...bars.map((b) => b.e)))}">${label}</span>` : "") + `</div>`;
  const pin = (p: { at: number; before: boolean }) => `<b${p.before ? ' class="before"' : ""} style="left:${pc(p.at)}"></b>`;
  const ticks = Array.from({ length: WIDE + 1 }, (_, t) => `<span style="left:${pc(t)}">${t}</span>`).join("");
  return `<div class="spans" role="img" aria-label="${words}"><div class="plot">${rows.map(row).join("")}${pins.map(pin).join("")}</div><div class="ticks">${ticks}</div></div>`;
}

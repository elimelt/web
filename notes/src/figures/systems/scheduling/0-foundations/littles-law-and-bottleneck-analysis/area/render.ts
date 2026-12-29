// Markup: one box. A square is one request inside for one millisecond. It
// stands in its request's row, or on the pile of its column.

import { esc } from "#lib/format.ts";
import { END, REQUESTS, WINDOW, inside, levels, sums, type Request } from "./model.ts";

export const ROWS = REQUESTS.length;
const pct = (x: number, of: number): string => `${((100 * x) / of).toFixed(3)}%`;
const fixed = (x: number, d: number): string => String(Number(x.toFixed(d)));

export const spoken = (r: Request): string => `arrives at ${r.start} ms and stays ${r.stay} ms`;

export function boxHtml(rs: Request[], held = "C"): string {
  const up = levels(rs);
  const squares = rs
    .map((r, i) =>
      up[i]
        .map((l, k) => {
          const t = r.start + k;
          const drop = ROWS - 1 - l - i;
          return `<i class="${t >= WINDOW ? "lla-out" : ""}${r.name === held ? " lla-held" : ""}" data-r="${i}" style="left:${pct(t, END)};top:${pct(i, ROWS)};--drop:${drop * 100}%"></i>`;
        })
        .join(""),
    )
    .join("");
  const s = sums(rs);
  return `${squares}<u class="lla-mean" style="bottom:${pct(s.mean, ROWS)};width:${pct(WINDOW, END)}"><b>average ${fixed(s.mean, 2)}</b></u>`;
}

export function barHtml(r: Request, i: number, live: boolean, held = "C"): string {
  return `<span class="lla-bar${r.name === held ? " lla-on" : ""}" data-r="${i}"${live ? ' tabindex="0"' : ""} role="slider" aria-valuemin="0" aria-valuemax="${WINDOW - 1}" aria-valuenow="${r.start}" aria-valuetext="${esc(spoken(r))}" aria-label="Request ${r.name}. Left and right arrows move it, up and down change its stay." style="${barStyle(r, i)}"><b>${r.name}</b><em></em></span>`;
}

export const barStyle = (r: Request, i: number): string => `left:${pct(r.start, END)};width:${pct(r.stay, END)};top:${pct(i, ROWS)}`;

export function sumsHtml(rs: Request[]): string {
  const s = sums(rs);
  const tail = s.after ? `<span class="lla-after">and ${s.after} after the watching stopped</span>` : `<span class="lla-after"></span>`;
  return `<span>By rows</span><span>${rs.length} requests × ${fixed(s.stay, 2)} ms each</span><b>= ${s.rows}</b><span></span>
<span>By columns</span><span>${WINDOW} ms × ${fixed(s.mean, 2)} inside</span><b>= ${s.columns}</b>${tail}`;
}

export function describe(rs: Request[]): string {
  const counts = Array.from({ length: WINDOW }, (_, t) => inside(rs, t));
  return `Eight requests over ${WINDOW} ms. Number inside at each millisecond: ${counts.join(" ")}.`;
}

export function render(): string {
  const ticks = [0, 5, 10, 15, 20].map((t) => `<span style="left:${pct(t, END)}">${t}${t === 20 ? " ms" : ""}</span>`).join("");
  return `<label class="lla-fall"><input type="checkbox" name="fall"> Let the squares fall</label>
<div class="lla-box" data-part="box" style="--cols:${END};--rows:${ROWS}">
<div class="lla-window" style="width:${pct(WINDOW, END)}"></div>
<div data-part="squares">${boxHtml(REQUESTS)}</div>
<div data-part="bars">${REQUESTS.map((r, i) => barHtml(r, i, false)).join("")}</div>
</div>
<div class="lla-axis" aria-hidden="true">${ticks}</div>
<div class="lla-sums" data-part="sums" aria-live="polite">${sumsHtml(REQUESTS)}</div>`;
}

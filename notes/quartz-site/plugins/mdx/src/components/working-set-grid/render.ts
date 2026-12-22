// Markup for the working set grid: pages as rows and virtual time as
// columns, one painted reference per column, a window bracket W(t, T) on the
// grid, the resident-set size of the chosen policy under it, and a table of
// faults and space-time for the working set, VMIN and LRU. The client
// redraws the SVG and the table body from these functions.

import { esc, num } from "../../shared/format";
import { COLS, DEFAULT_REFS, lru, PAGES, parseRefs, vmin, workingSet, workingSetAt, type Policy } from "./model";

const P = "working-set-grid";

export type Which = "ws" | "vmin" | "lru";

export interface State {
  refs: number[];
  T: number;
  t: number;
  m: number;
  show: Which;
  /** Keyboard cursor on the grid: [column, page], or null. */
  cursor: [number, number] | null;
}

export const initialState = (): State => ({ refs: parseRefs(DEFAULT_REFS), T: 4, t: 8, m: 3, show: "ws", cursor: null });

export interface Computed {
  ws: Policy;
  vmin: Policy;
  lru: Policy;
}

export const compute = (s: State): Computed => ({ ws: workingSet(s.refs, s.T), vmin: vmin(s.refs, s.T), lru: lru(s.refs, s.m) });

// ---- Geometry, shared with the client. The phone copy has taller rows and
// larger text in the same 640-unit width, so cells stay large enough to tap.

export interface Geo {
  phone: boolean;
  W: number;
  LEFT: number;
  CW: number;
  BAR_H: number;
  GRID_TOP: number;
  RH: number;
  GRID_BOTTOM: number;
  AXIS_Y: number;
  STRIP_TOP: number;
  STRIP_H: number;
  H: number;
  REF: number;
}

export function geo(phone: boolean): Geo {
  const k = phone ? 1.8 : 1;
  const W = 640;
  const LEFT = 34 * k;
  const CW = (W - LEFT - 6) / COLS;
  const BAR_H = 22 * k;
  const GRID_TOP = BAR_H + 4 * k;
  const RH = 26 * k;
  const GRID_BOTTOM = GRID_TOP + RH * PAGES.length;
  const AXIS_Y = GRID_BOTTOM + 16 * k;
  const STRIP_TOP = AXIS_Y + 8 * k;
  const STRIP_H = 54 * k;
  return { phone, W, LEFT, CW, BAR_H, GRID_TOP, RH, GRID_BOTTOM, AXIS_Y, STRIP_TOP, STRIP_H, H: STRIP_TOP + STRIP_H + 20 * k, REF: Math.min(16 * k, CW - 6) };
}

const set = (pages: number[]) => `{${pages.map((p) => PAGES[p]).join(", ")}}`;

/** The W(t, T) label: inside the bar if it fits, else beside it on the side with room. */
function wlabel(g: Geo, label: string, x0: number, x1: number): string {
  const W = g.W;
  const width = label.length * 7 * (g.phone ? 1.6 : 1);
  let x = (x0 + x1) / 2;
  let anchor = "middle";
  if (x1 - x0 < width + 16) {
    if (x1 + 8 + width <= W) [x, anchor] = [x1 + 8, "start"];
    else [x, anchor] = [x0 - (g.phone ? 22 : 12), "end"];
  }
  return `<text class="${P}-wlabel${anchor === "middle" ? ` ${P}-inbar` : ""}" x="${x}" y="${g.BAR_H * 0.7}" text-anchor="${anchor}">${esc(label)}</text>`;
}

export function svg(s: State, c: Computed, enabled: boolean, phone = false): string {
  const g = geo(phone);
  const { W, LEFT, CW, BAR_H, GRID_TOP, RH, GRID_BOTTOM, AXIS_Y, STRIP_TOP, STRIP_H, H } = g;
  const xOf = (col: number) => LEFT + col * CW;
  const yOf = (page: number) => GRID_TOP + page * RH;
  const pol = c[s.show];
  const parts: string[] = [];
  const lo = s.t - s.T + 1; // first time in the window, may be < 1
  const x0 = xOf(Math.max(0, lo - 1));
  const x1 = xOf(s.t);
  const wset = workingSetAt(s.refs, s.t, s.T);

  // Page labels and row rules; pages in W(t, T) are bold.
  for (let p = 0; p < PAGES.length; p++) {
    const y = yOf(p);
    parts.push(`<text class="${P}-page${wset.includes(p) ? ` ${P}-inw` : ""}" x="${LEFT / 2}" y="${y + RH / 2 + (phone ? 8 : 5)}" text-anchor="middle">${PAGES[p]}</text>`);
  }
  // Cells: residency shading, then references.
  const cells: string[] = [];
  for (let i = 0; i < COLS; i++) {
    for (let p = 0; p < PAGES.length; p++) {
      const res = pol.resident[i]?.[p];
      cells.push(`<rect class="${P}-cell${res ? ` ${P}-res` : ""}" x="${xOf(i) + 0.5}" y="${yOf(p) + 0.5}" width="${CW - 1}" height="${RH - 1}" data-col="${i}" data-page="${p}"/>`);
    }
  }
  parts.push(`<g class="${P}-cells" data-part="cells"${enabled ? ` tabindex="0"` : ""} role="group" aria-label="Reference string, ${esc(s.refs.map((p) => PAGES[p]).join(" "))}. Click or drag on the grid to set the page referenced at each time; with the keyboard, arrow keys move and Space sets.">${cells.join("")}</g>`);
  s.refs.forEach((p, i) => {
    const cx = xOf(i) + CW / 2;
    const cy = yOf(p) + RH / 2;
    const f = pol.fault[i];
    parts.push(`<rect class="${P}-ref${f ? ` ${P}-fault` : ""}" x="${cx - g.REF / 2}" y="${cy - g.REF / 2}" width="${g.REF}" height="${g.REF}" rx="3"/>`);
  });
  if (s.cursor) {
    const [ci, cp] = s.cursor;
    parts.push(`<rect class="${P}-cursor" x="${xOf(ci) + 1.5}" y="${yOf(cp) + 1.5}" width="${CW - 3}" height="${RH - 3}" rx="3"/>`);
  }
  // The window bracket over the grid.
  parts.push(`<rect class="${P}-window" x="${x0}" y="${GRID_TOP - 2}" width="${x1 - x0}" height="${GRID_BOTTOM - GRID_TOP + 4}" rx="3"/>`);
  // Its handle bar: drag the bar to move t, the knob to change T.
  const label = `W(${s.t}, ${s.T}) = ${set(wset)}`;
  const tab = enabled ? ` tabindex="0"` : "";
  parts.push(
    `<g class="${P}-bar" data-part="bar"${tab} role="slider" aria-label="Window end t" aria-valuemin="1" aria-valuemax="${COLS}" aria-valuenow="${s.t}" aria-valuetext="t = ${s.t}, ${esc(label)}">` +
      `<rect x="${x0}" y="0" width="${x1 - x0}" height="${BAR_H}" rx="3"/>` +
      `</g>`,
    wlabel(g, label, x0, x1),
    `<g class="${P}-knob" data-part="knob"${tab} role="slider" aria-label="Window length T" aria-valuemin="1" aria-valuemax="${COLS}" aria-valuenow="${s.T}">` +
      `<rect x="${x0 - 7 * (phone ? 1.6 : 1)}" y="-1" width="${14 * (phone ? 1.6 : 1)}" height="${BAR_H + 2}" rx="4"/><line x1="${x0 - 2}" x2="${x0 - 2}" y1="${BAR_H * 0.25}" y2="${BAR_H * 0.75}"/><line x1="${x0 + 2}" x2="${x0 + 2}" y1="${BAR_H * 0.25}" y2="${BAR_H * 0.75}"/>` +
      `</g>`,
  );
  // Time axis.
  for (let i = 0; i < COLS; i++) {
    const t = i + 1;
    const minor = t !== 1 && t % 5 !== 0;
    parts.push(`<text class="${P}-tick${minor ? ` ${P}-minor` : ""}${t === s.t ? ` ${P}-now` : ""}" x="${xOf(i) + CW / 2}" y="${AXIS_Y}" text-anchor="middle">${t}</text>`);
  }
  // Resident-set size of the chosen policy, one bar per reference.
  const max = PAGES.length;
  pol.sizes.forEach((n, i) => {
    const h = (n / max) * (STRIP_H - 12 * (phone ? 1.8 : 1));
    const y = STRIP_TOP + STRIP_H - h;
    parts.push(
      `<rect class="${P}-size${i + 1 >= lo && i + 1 <= s.t ? ` ${P}-inwin` : ""}" x="${xOf(i) + 4}" y="${y}" width="${CW - 8}" height="${h}" rx="2"/>` +
        `<text class="${P}-sizet" x="${xOf(i) + CW / 2}" y="${y - 3}" text-anchor="middle">${n}</text>`,
    );
  });
  parts.push(`<line class="${P}-base" x1="${LEFT}" x2="${W - 6}" y1="${STRIP_TOP + STRIP_H}" y2="${STRIP_TOP + STRIP_H}"/>`);
  parts.push(`<text class="${P}-tick" x="${LEFT}" y="${H - 4}">resident pages under ${s.show === "ws" ? "the working set" : s.show === "vmin" ? "VMIN" : "LRU"}</text>`);
  return `<svg class="${P}-svg ${P}-${phone ? "phone" : "wide"}" viewBox="0 0 ${W} ${H}">${parts.join("")}</svg>`;
}

export const svgs = (s: State, c: Computed, enabled: boolean): string => svg(s, c, enabled, false) + svg(s, c, enabled, true);

export function tableBody(s: State, c: Computed, enabled: boolean): string {
  const dis = enabled ? "" : " disabled";
  const n = s.refs.length;
  const row = (which: Which, label: string, extra = "") => {
    const p = c[which];
    return (
      `<tr class="${P}-row${s.show === which ? ` ${P}-shown` : ""}">` +
      `<th scope="row"><button type="button" name="show-${which}" aria-pressed="${s.show === which}"${dis}>${label}</button>${extra}</th>` +
      `<td>${p.faults}</td><td>${p.spaceTime}</td><td>${num(p.spaceTime / n, 2)}</td></tr>`
    );
  };
  const frames =
    `<span class="${P}-frames"><button type="button" name="m-less" aria-label="Fewer LRU frames"${s.m <= 1 ? " disabled" : dis}>−</button>` +
    `<output name="m">${s.m} frames</output>` +
    `<button type="button" name="m-more" aria-label="More LRU frames"${s.m >= PAGES.length ? " disabled" : dis}>+</button></span>`;
  return [row("ws", `Working set, T = ${s.T}`), row("vmin", `VMIN, T = ${s.T}`), row("lru", "LRU", frames)].join("");
}

export function render(): string {
  const s = initialState();
  const c = compute(s);
  return [
    `<figure class="${P}">`,
    `<div class="${P}-plot" data-part="plot">${svgs(s, c, false)}</div>`,
    `<table class="${P}-table"><thead><tr><th scope="col">Policy (shown on the grid)</th><th scope="col">Faults</th><th scope="col">Space-time</th><th scope="col">Mean resident</th></tr></thead>`,
    `<tbody data-part="rows">${tableBody(s, c, false)}</tbody></table>`,
    `<figcaption>Each column is one reference in virtual time; click or drag on the grid to change which page it references. Drag the bar above the grid to move the window end t and its left knob to change T. Shaded cells are the pages resident under the chosen policy, and red references are faults. The first ten references are the example in the text. Space-time is the sum over references of the number of resident pages.</figcaption>`,
    `</figure>`,
  ].join("");
}

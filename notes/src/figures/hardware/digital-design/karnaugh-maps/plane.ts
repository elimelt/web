// The drawn plane: six by six cells, the map in the middle and its repeats
// around it. Positions are in cells from the top left corner of the drawing.

import { GRAY, WINDOW, bits, type Literal } from "./model.ts";

export const pct = (cellsFromEdge: number): string => `${+((cellsFromEdge / 6) * 100).toFixed(3)}%`;
export const box = (r: number, c: number): string => `left:${pct(c + 1)};top:${pct(r + 1)}`;
const inMap = (i: number) => i >= 0 && i < 4;

export const literalsHtml = (p: Literal[]): string =>
  p.length ? p.map((l) => (l.bar ? `<i class="km-bar">${l.name}</i>` : `<i>${l.name}</i>`)).join("") : "<i>1</i>";
export const literalsSay = (p: Literal[]): string => (p.length ? p.map((l) => (l.bar ? `not ${l.name}` : l.name)).join(" ") : "1");

/** Row and column labels; digit(axis, position, index) may mark single digits. */
export function labels(order: readonly number[] = GRAY, digit: (axis: "r" | "c", at: number, i: number) => string = () => ""): string {
  const one = (axis: "r" | "c") =>
    WINDOW.map((at) => {
      const code = bits(order[(at + 4) % 4], 2);
      const html = [...code].map((d, i) => `<i${digit(axis, at, i)}>${d}</i>`).join("");
      return `<span class="km-lab${inMap(at) ? "" : " km-far"}" style="${axis === "r" ? "top" : "left"}:${pct(at + 1.5)}">${html}</span>`;
    }).join("");
  return `<div class="km-cols" aria-hidden="true">${one("c")}</div><div class="km-rows" aria-hidden="true">${one("r")}</div><div class="km-axes" aria-hidden="true"><span>CD</span><span>AB</span></div>`;
}

export const FRAME = `<div class="km-veil" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="km-frame" aria-hidden="true"></div>`;

/** The window position under a pointer, or null outside when not clamped. */
export function under(x: number, y: number, area: { left: number; top: number; width: number; height: number }): { r: number; c: number } {
  const at = (v: number, from: number, size: number) => Math.min(4, Math.max(-1, Math.floor(((v - from) / size) * 6) - 1));
  return { r: at(y, area.top, area.height), c: at(x, area.left, area.width) };
}

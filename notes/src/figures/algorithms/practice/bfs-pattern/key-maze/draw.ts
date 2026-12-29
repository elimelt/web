// Draws one floor of the maze as SVG: walls, door, key, exit, numbered marks
// and a route. Half of the outer wall is cropped to give the cells more room.

import { DOOR, EXIT, GATE, KEY, ROWS, START, same, type Cell, type Mark, type State } from "./model.ts";

export const U = 28;
export const W = (ROWS[0].length - 1) * U;
export const H = (ROWS.length - 1) * U;

/** Top left corner of a cell. */
export const left = (c: Cell): number => (c[1] - 0.5) * U;
export const top = (c: Cell): number => (c[0] - 0.5) * U;
const mid = (c: Cell): [number, number] => [left(c) + U / 2, top(c) + U / 2];

export function walls(blocked = false): string {
  let d = "";
  ROWS.forEach((row, r) => {
    for (const m of row.matchAll(/#+/g)) {
      const x0 = Math.max(0, (m.index - 0.5) * U);
      const x1 = Math.min(W, (m.index + m[0].length - 0.5) * U);
      const y0 = Math.max(0, (r - 0.5) * U);
      const y1 = Math.min(H, (r + 0.5) * U);
      d += `M${x0} ${y0}H${x1}V${y1}H${x0}z`;
    }
  });
  const gate = blocked ? `<rect class="km-gate" x="${left(GATE)}" y="${top(GATE)}" width="${U}" height="${U}"/>` : "";
  return `<path class="km-wall" d="${d}"/>${gate}`;
}

/** A key, about 18 wide, centred on x, y. */
export const keyIcon = (x: number, y: number): string =>
  `<g class="km-key" transform="translate(${x} ${y})"><circle cx="-5" r="3.6"/><path d="M-1.4 0H9M8 0v4M4.5 0v3"/></g>`;

export function door(open: boolean): string {
  const [x, y] = [left(DOOR), top(DOOR)];
  return open
    ? `<rect class="km-door" x="${x}" y="${y}" width="4" height="${U}"/>`
    : `<rect class="km-door" x="${x}" y="${y + U / 2 - 5}" width="${U}" height="10"/><circle class="km-hole" cx="${x + U / 2}" cy="${y + U / 2}" r="2"/>`;
}

export function exit(): string {
  const [x, y] = mid(EXIT);
  return `<rect class="km-exit" x="${left(EXIT) + 1.5}" y="${top(EXIT) + 1.5}" width="${U - 3}" height="${U - 3}"/><text class="km-out" x="${x}" y="${y + 4}">out</text>`;
}

const strong = (m: Mark, now: number, done: boolean): string => (m.steps === now && (!done || same(m.cell, EXIT)) ? " km-now" : "");

/** Marked cells: tinted by whether the key was held, the newest ones strongest. Once the way out is known, only the exit is. */
export const fills = (list: readonly Mark[], now: number, done = false): string =>
  list
    .filter((m) => m.steps <= now)
    .map((m) => `<rect class="km-fill ${m.key ? "km-with" : "km-without"}${strong(m, now, done)}" x="${left(m.cell)}" y="${top(m.cell)}" width="${U}" height="${U}"/>`)
    .join("");

/** The step that marked each of them. */
export const numbers = (list: readonly Mark[], now: number, done = false): string =>
  list
    .filter((m) => m.steps <= now)
    .map((m) => `<text class="km-n${strong(m, now, done)}" x="${mid(m.cell)[0]}" y="${mid(m.cell)[1] + 4.5}">${m.steps}</text>`)
    .join("");

/** The route as one line for each half, before and after the key. With `apart` they don't cover each other. */
export function trail(route: readonly State[], apart = 0): string {
  const from = route.findIndex((s) => s.key);
  const line = (part: readonly State[], cls: string, shift: number) =>
    part.length > 1 ? `<path class="km-trail ${cls}" d="M${part.map((s) => mid(s.cell).map((v) => v + shift).join(" ")).join("L")}"/>` : "";
  if (from < 0) return line(route, "km-without", -apart);
  return line(route.slice(0, from + 1), "km-without", -apart) + line(route.slice(from), "km-with", apart);
}

export function begin(): string {
  const [x, y] = mid(START);
  return `<circle class="km-start" cx="${x}" cy="${y}" r="10.5"/>`;
}

export const atKey = (s: State): boolean => same(s.cell, KEY);
export const keyAt = (): string => keyIcon(...mid(KEY));
export const walker = (s: State): string => {
  const [x, y] = mid(s.cell);
  return `<g class="km-walker"><circle cx="${x}" cy="${y}" r="8"/>${s.key ? keyIcon(x, y) : ""}</g>`;
};
/** The cells someone can walk straight to. */
export const dots = (list: readonly State[]): string => list.map((s) => `<circle class="km-dot" cx="${mid(s.cell)[0]}" cy="${mid(s.cell)[1]}" r="2.6"/>`).join("");

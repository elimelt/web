// Markup for one step in the plane: thick arrows before it, thin ones after.

import type { Vec } from "../two-pieces/model.ts";
import { NEXT, PIECES, START, nextPieces } from "./model.ts";

const UNIT = 75, LEFT = -0.62, RIGHT = 4.1, TOP = 2.3, BOTTOM = -1.3;
const at = ([x, y]: Vec): [number, number] => [(x - LEFT) * UNIT, (TOP - y) * UNIT];
const f = (v: number): string => v.toFixed(1);

function line(cls: string, a: Vec, b: Vec): string {
  const [[x1, y1], [x2, y2]] = [at(a), at(b)];
  return `<line class="${cls}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`;
}

function arrow(cls: string, to: Vec): string {
  const [x, y] = at(to), [ox, oy] = at([0, 0]);
  const n = Math.hypot(x - ox, y - oy), [ux, uy] = [(x - ox) / n, (y - oy) / n];
  const back = (d: number, w: number) => `${f(x - ux * d - uy * w)},${f(y - uy * d + ux * w)}`;
  return `<g class="${cls}"><line x1="${f(ox)}" y1="${f(oy)}" x2="${f(x - ux * 8)}" y2="${f(y - uy * 8)}"/><polygon points="${f(x)},${f(y)} ${back(10, 5)} ${back(10, -5)}"/></g>`;
}

function label(cls: string, p: Vec, dx: number, dy: number, ...rows: string[]): string {
  const [x, y] = at(p);
  return rows.map((t, i) => `<text class="${cls}" x="${f(x + dx)}" y="${f(y + dy + i * 16)}">${t}</text>`).join("");
}

export function render(): string {
  const [big, small] = nextPieces, [a, b] = PIECES.map((p) => p.at0);
  return `<svg viewBox="0 0 ${f((RIGHT - LEFT) * UNIT)} ${f((TOP - BOTTOM) * UNIT)}" aria-hidden="true">
${line("os-axis", [-0.6, 0], [3.6, 0])}${line("os-axis", [0, -1.25], [0, 2.25])}
${line("os-side", a, START)}${line("os-side", b, START)}${line("os-side", big, NEXT)}${line("os-side", small, NEXT)}
${arrow("os-first os-after", big)}${arrow("os-second os-after", small)}${arrow("os-sum os-after", NEXT)}
${arrow("os-first", a)}${arrow("os-second", b)}${arrow("os-sum", START)}
${label("os-end", a, -9, -5, "(\u00bd, \u00bd)")}${label("os-end", b, -9, 14, "(\u00bd, \u2212\u00bd)")}${label("os-bold", START, 8, -5, "start (1, 0)")}
${label("", big, 10, 4, "(2, 2), \u00d7 4")}${label("", small, 10, 10, "(1, \u22121), \u00d7 2")}${label("os-bold", NEXT, 9, 0, "(3, 1)", "one step on")}
</svg>`;
}

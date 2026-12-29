// Two books' vectors and a reader's, drawn as the 32 numbers they are, each one
// cell longer. data.json comes from export_vectors.py.

import { esc } from "#lib/format.ts";
import data from "./data.json" with { type: "json" };

const STEP = 9.6;
const HALF = 17;
const LONG = 32 * STEP + 10;
const CELL = 58;
const MOST = Math.max(...[data.user, ...data.books.map((b) => b.vector)].flat().map(Math.abs));

const f = (x: number): string => x.toFixed(1);
/** Two decimals, with a real minus sign. */
export const num = (x: number): string => x.toFixed(2).replace("-", "−");

export const dot = (a: number[], b: number[]): number => a.reduce((s, x, i) => s + x * b[i], 0);

function row(y: number, name: string, v: number[], extra: string): string {
  const mid = y + 9 + HALF;
  const bars = v
    .map((x, i) => {
      const h = (Math.abs(x) / MOST) * HALF;
      return `<rect class="tc-${x < 0 ? "down" : "up"}" x="${f(i * STEP)}" y="${f(x < 0 ? mid : mid - h)}" width="${STEP - 2.4}" height="${f(h)}"/>`;
    })
    .join("");
  return `<text class="tc-name" y="${y}">${esc(name)}</text>${bars}<path class="tc-zero" d="M0 ${mid}H${f(32 * STEP - 2.4)}"/>
<rect class="tc-cell" x="${f(LONG)}" y="${y + 9}" width="${CELL}" height="${2 * HALF}" rx="3"/><text class="tc-extra" x="${f(LONG + CELL / 2)}" y="${mid + 5}" text-anchor="middle">${extra}</text>`;
}

export function render(): string {
  const right = 560;
  const books = data.books
    .map((b, i) => {
      const y = 100 + i * 74;
      return `${row(y, b.title, b.vector, num(b.logP))}<text class="tc-sum" x="${right}" y="${y + 31}" text-anchor="end">${num(b.score)} − ${num(-b.logP)} = <tspan class="tc-total">${num(b.score + b.logP)}</tspan></text>`;
    })
    .join("");
  return `<svg viewBox="0 0 560 222" role="img" aria-label="The reader's 32 numbers and a last cell holding b. Under them each book's 32 numbers and a last cell holding log p. ${data.books.map((b) => `${esc(b.title)}: ${num(b.score)} without the last cell, ${num(b.score + b.logP)} with it`).join(". ")}.">
<text class="tc-tick" x="${f(LONG + CELL / 2)}" y="14" text-anchor="middle">b</text>${row(14, "The reader", data.user, "1")}
<text class="tc-tick" x="${f(LONG + CELL / 2)}" y="93" text-anchor="middle">log p</text><text class="tc-tick" x="${right}" y="93" text-anchor="end">product with the reader</text>${books}</svg>`;
}

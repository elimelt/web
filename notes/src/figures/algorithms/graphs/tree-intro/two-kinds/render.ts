// Markup for the six dots: the drawing, one row per line in the order drawn,
// and the subtraction that the last row leaves.

import { BUDGET, DOTS, START, ledger, neighbours, totals, type Line } from "./model.ts";

export const AT: Record<string, [number, number]> = { a: [58, 34], b: [28, 138], c: [128, 202], d: [178, 26], e: [292, 76], f: [258, 190] };
const R = 13;
const WORDS = ["no", "one", "two", "three", "four", "five"];
const s = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const name = (l: Line) => `${l[0]}–${l[1]}`;

/** A line from rim to rim of its two dots. */
const segment = (l: Line, cls: string, more = "") => {
  const [[x1, y1], [x2, y2]] = [AT[l[0]], AT[l[1]]];
  const k = R / Math.hypot(x2 - x1, y2 - y1);
  const at = (from: number, to: number) => (from + (to - from) * k).toFixed(1);
  return `<line class="${cls}" x1="${at(x1, x2)}" y1="${at(y1, y2)}" x2="${at(x2, x1)}" y2="${at(y2, y1)}"${more}/>`;
};

export const linesSvg = (lines: Line[]): string =>
  ledger(lines)
    .map((step) => `<g class="tk-line ${step.joins ? "tk-join" : "tk-close"}" data-line="${step.line}">${segment(step.line, "tk-hit")}${segment(step.line, "tk-ink", step.joins ? ' stroke="currentColor"' : ' stroke="currentColor" stroke-dasharray="8 5"')}</g>`)
    .join("");

export function dotLabel(lines: Line[], dot: string): string {
  const to = neighbours(lines, dot);
  return `Dot ${dot}, ${to.length ? `lines to ${to.join(", ")}` : "no lines"}`;
}

const dots = (lines: Line[]) =>
  [...DOTS]
    .map((d) => `<g class="tk-dot" data-dot="${d}" role="button" aria-pressed="false" aria-label="${dotLabel(lines, d)}"><circle class="tk-reach" cx="${AT[d][0]}" cy="${AT[d][1]}" r="24" fill="none"/><circle class="tk-disc" cx="${AT[d][0]}" cy="${AT[d][1]}" r="${R}" fill="none" stroke="currentColor"/><text x="${AT[d][0]}" y="${AT[d][1] + 4.5}" font-size="14" text-anchor="middle">${d}</text></g>`)
    .join("");

export function verdict(lines: Line[]): string {
  const { pieces, closers } = totals(lines);
  const used = lines.length;
  if (pieces === 1 && closers) return `All connected, and a loop, but that took ${used} lines.`;
  const state = closers
    ? `There is a loop, but the dots are in ${pieces} pieces.`
    : pieces === 1
      ? "All connected, but there is no loop."
      : `${pieces} pieces and no loop.`;
  if (used < BUDGET) return `${state} ${s(BUDGET - used, "line").replace(/^\d/, (n) => WORDS[+n].replace(/^./, (c) => c.toUpperCase()))} left.`;
  return used > BUDGET ? `${state} That is ${WORDS[used - BUDGET] ?? used - BUDGET} too many already.` : state;
}

export function rows(lines: Line[]): string {
  const row = (cls: string, head: string, what: string, p: number, r: number) => `<tr class="${cls}"><th scope="row">${head}</th><td>${what}</td><td class="tk-n tk-p">${p}</td><td class="tk-n tk-r">${r}</td></tr>`;
  return (
    row("tk-none", "", "no lines yet", DOTS.length, 0) +
    ledger(lines)
      .map((x) => row(x.joins ? "tk-join" : "tk-close", name(x.line), x.joins ? "joins two pieces" : "closes a loop", x.pieces, x.closers))
      .join("")
  );
}

export function sum(lines: Line[]): string {
  const { pieces, closers } = totals(lines);
  return `${s(DOTS.length, "dot")} − ${s(lines.length, "line")} = ${s(pieces, "piece")} − ${s(closers, "closer")}`;
}

export function render(lines: Line[] = START): string {
  return `<div class="tk-draw"><svg viewBox="0 0 320 226" role="group" aria-label="Six dots and the lines between them"><g data-part="lines">${linesSvg(lines)}</g><line class="tk-rubber" data-part="rubber" visibility="hidden"/>${dots(lines)}</svg>
<p class="tk-hint">Pick two dots to draw a line, or to remove it.</p></div>
<div class="tk-count"><table><thead><tr><th scope="col">Line</th><td></td><th scope="col" class="tk-n">Pieces</th><th scope="col" class="tk-n">Closers</th></tr></thead><tbody data-part="rows">${rows(lines)}</tbody></table>
<p class="tk-sum" data-part="sum">${sum(lines)}</p></div>
<p class="tk-verdict" data-part="verdict" aria-live="polite">${verdict(lines)}</p>`;
}

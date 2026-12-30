// Three points, the line so far, and a table with a row for every move.
import { errors, inTurn, squares, type Kind, type Line } from "../moves.ts";
import { frame, gaps, H, num, points, short, stroke, W } from "../draw.ts";

export interface Row { line: Line; kind?: Kind; n: number }
const SHOWN = 5;
/** Moves made when the page opens: the slope is still short of the best, -3. */
export const OPEN = 10;

export function plotHtml(rows: Row[]): string {
  const now = rows[rows.length - 1];
  const before = rows.slice(-4, -1).map((r, i, all) => stroke(r.line, `ls-old ls-old-${all.length - i}`));
  const say = `The line has height ${short(now.line.h)} at t = 0 and slope ${short(now.line.s)}. Its errors at the three points are ${errors(now.line).map((e) => short(e)).join(", ")}.`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${say}">${frame()}${before.join("")}${gaps(now.line)}${stroke(now.line, "ls-line")}${points()}</svg>`;
}

export function tableHtml(rows: Row[]): string {
  const shown = rows.slice(-SHOWN);
  const cells = shown.map(({ line, kind, n }, i) => {
    const last = i === shown.length - 1 ? ' class="ls-now"' : "";
    const move = kind ? `<span class="ls-k ls-${kind}">best ${kind}</span>` : "start";
    return `<tr${last}><td>${n || ""}</td><th scope="row">${move}</th><td${kind === "height" ? ' class="ls-new"' : ""}>${num(line.h, 2)}</td><td${kind === "slope" ? ' class="ls-new"' : ""}>${num(line.s, 2)}</td><td>${num(squares(line), 2)}</td></tr>`;
  });
  while (cells.length < SHOWN) cells.push('<tr aria-hidden="true"><td colspan="5">&nbsp;</td></tr>');
  return `<thead><tr><th></th><th scope="col">move</th><th scope="col">height</th><th scope="col">slope</th><th scope="col">squares</th></tr></thead><tbody>${cells.join("")}</tbody>`;
}

export function start(lines: Line[]): Row[] {
  return lines.map((line, n) => ({ line, n, kind: n ? (n % 2 ? "height" : "slope") : undefined }));
}

export function render(): string {
  const p = 0;
  const rows = start(inTurn(p, OPEN));
  return `<div class="ls-two"><div data-part="plot">${plotHtml(rows)}</div>
<div><div class="ls-buttons"><button type="button" name="height" disabled><span class="ls-k ls-height">Best height</span></button><button type="button" name="slope" disabled><span class="ls-k ls-slope">Best slope</span></button><button class="ls-again" type="button" name="again" disabled>Start over</button></div>
<p class="ls-say" data-part="say" aria-live="polite">Height is measured at t = 0. Squares is the sum of the squared errors.</p>
<table class="ls-moves" data-part="table">${tableHtml(rows)}</table></div></div>`;
}

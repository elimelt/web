// Servers bought against servers' worth of requests served. The lines are SVG
// that scales with the page; the words are HTML on top and keep their size.

import { COPIES, MOST, ring, table } from "./model.ts";

const SIZE = 64;
/** SVG units per server, across and up. */
const X = 10;
const Y = 6.25;
const y = (v: number): number => SIZE - v;
const xy = (n: number, v: number): string => `${n * X} ${(y(v) * Y).toFixed(1)}`;
const path = (v: number[]): string => v.map((u, i) => `${i ? "L" : "M"}${xy(i + 1, u)}`).join("");
const at = (x: number, v: number): string => `left:${((x / SIZE) * 100).toFixed(2)}%;top:${((y(v) / SIZE) * 100).toFixed(2)}%`;

export function plotHtml(n: number, copies: number): string {
  const line = table(copies);
  const u = line[n - 1];
  // Flat lines carry their name on top; rising ones underneath, clear of the dashed line.
  const under = copies > 1;
  const end = under ? Math.min(...line.slice(MOST - 27)) : line[MOST - 1];
  const ghost = copies ? `<path class="sc-ghost" d="${path(table(0))}"/>` : "";
  const grid = [16, 32, 48].map((v) => `<path class="sc-grid" d="M${xy(0, v)}H640"/>`).join("");
  return `<svg viewBox="0 0 640 400" aria-hidden="true">${grid}<path class="sc-all" d="M${xy(0, 0)}L${xy(64, 64)}"/><path class="sc-ring" d="${path(ring)}"/>${ghost}<path class="sc-line" d="${path(line)}"/><path class="sc-at" d="M${xy(n, 0)}L${xy(n, u)}"/></svg>
<span class="sc-dot" style="${at(n, u)}"></span>
<span class="sc-label sc-left" style="${at(41, 45)}">every server busy</span>
<span class="sc-label sc-under" style="${at(64, ring[MOST - 1])}">ring, 256 points each</span>
<span class="sc-label ${under ? "sc-under" : "sc-over"} sc-main" style="${at(64, end)}">${copies ? `${copies} ${copies === 1 ? "key" : "keys"} copied` : "table filled by load"}</span>
${[16, 32, 48, 64].map((v) => `<span class="sc-tick" style="${at(0, v)}">${v}</span>`).join("")}`;
}

export function saysHtml(n: number, copies: number): string {
  const u = table(copies)[n - 1];
  return `<b>${n}</b> ${n === 1 ? "server does" : "servers do"} the work of <b>${u.toFixed(1)}</b>.`;
}

export function render(): string {
  const radios = COPIES.map((c) => `<label><input type="radio" name="sc-copies" value="${c}"${c ? "" : " checked"} disabled> ${c || "none"}</label>`).join("");
  return `<p class="sc-title">Servers' worth of requests served</p>
<div class="sc-plot" data-part="plot">${plotHtml(32, 0)}</div>
<div class="sc-slide"><input type="range" name="servers" min="1" max="${MOST}" value="32" aria-label="Servers in the cluster" disabled><div aria-hidden="true"><span>1</span><span>servers in the cluster</span><span>${MOST}</span></div></div>
<p class="sc-says" data-part="says" aria-live="polite">${saysHtml(32, 0)}</p>
<fieldset class="sc-copies"><legend>Hottest keys copied to every server:</legend>${radios}</fieldset>`;
}

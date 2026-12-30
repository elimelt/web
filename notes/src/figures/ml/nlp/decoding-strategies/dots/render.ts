// Markup of the 300 dots, the slider with the two charts above it, and the
// sentence that is followed.

import { COLUMNS, FIRST, LAST, BIN, N, type Rule, type Shown, WIDTHS, bleu, followed, logp, members, shown, stack } from "./model.ts";

export const START = { rule: "raw" as Rule, k: 7 };
const PITCH = 9;
const RISE = 7;
/** The tallest pile over all sixteen states. */
const ROWS = 1 + Math.max(...(["raw", "norm"] as Rule[]).flatMap((r) => WIDTHS.flatMap((_, k) => stack(r, k).map((d) => d.row))));
const W = 2 * COLUMNS * PITCH;
const H = ROWS * RISE;

export const place = (d: { col: number; row: number }): string => `translate(${(d.col + 0.5) * PITCH} ${H - (d.row + 0.5) * RISE})`;
/** Where a share of the human length stands, in percent of the drawing's width. */
const at = (share: number): string => `${((100 * share) / (LAST + BIN)).toFixed(2)}%`;
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
export const minus = (x: number, d = 2): string => (x < 0 ? "−" : "") + Math.abs(x).toFixed(d);

export function followedHtml(s: Shown): string {
  return `<p class="dd-source"><small>English</small> <span lang="en">${esc(s.source)}</span></p>
<p class="dd-text"><small>Returned</small> <span lang="de">${esc(s.text)}</span></p>
<p class="dd-score">Total ${minus(s.logp)} over ${s.tokens} tokens, ${minus(s.logp / s.tokens)} each. A blank scores ${minus(s.blank)}.</p>`;
}

export const countText = (kind: "short" | "english", n: number): string => (kind === "short" ? `<b>${n}</b> cut short` : `<b>${n}</b> left in English`);

function chart(name: string, label: string, of: (r: Rule) => number[], low: number, high: number, digits: number): string {
  const y = (v: number) => ((100 * (high - v)) / (high - low)).toFixed(1);
  const x = (k: number) => ((100 * k) / (WIDTHS.length - 1)).toFixed(2);
  const line = (r: Rule) => `<g data-rule="${r}">${of(r).slice(1).map((v, k) => `<line x1="${x(k)}" y1="${y(of(r)[k])}" x2="${x(k + 1)}" y2="${y(v)}"/>`).join("")}</g>`;
  const dots = (["norm", "raw"] as Rule[]).map((r) => of(r).map((v, k) => `<i data-rule="${r}" data-k="${k}" style="left:${x(k)}%;top:${y(v)}%"></i>`).join("")).join("");
  return `<div class="dd-chart" data-chart="${name}"><p>${label} <output name="${name}">${minus(of(START.rule)[START.k], digits)}</output></p>
<div class="dd-plot" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${line("norm")}${line("raw")}</svg>${dots}</div></div>`;
}

export function render(): string {
  const dots = stack(START.rule, START.k);
  // The followed dot is drawn last, so that its ring lies on top.
  const order = [...Array.from({ length: N }, (_, i) => i).filter((i) => i !== FIRST), FIRST];
  const circles = order.map((i) => `<circle r="3.2" data-i="${i}"${dots[i].kind ? ` data-kind="${dots[i].kind}"` : ""}${i === FIRST ? ' class="dd-on"' : ""} transform="${place(dots[i])}"/>`).join("");
  const count = (kind: "short" | "english") => `<button type="button" name="${kind}" class="dd-${kind}" disabled title="Show the next one">${countText(kind, members(kind, START.rule, START.k).length)}</button>`;
  return `<fieldset class="dd-rule"><legend>Return the finished translation with the best</legend>
<label><input type="radio" name="dd-rule" value="raw" checked disabled> total score</label>
<label><input type="radio" name="dd-rule" value="norm" disabled> score per token</label></fieldset>
<div class="dd-field"><p class="dd-title">One dot per line of news, placed by the length of its translation</p>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="300 dots, one for each translation, placed by its length as a share of the human translation’s">${circles}</svg>
<p class="dd-axis" aria-hidden="true"><span style="left:0">empty</span><span style="left:${at(0.5)}">half as long</span><span style="left:${at(1)}">as long as a human’s</span></p>
<p class="dd-counts">${count("short")} ${count("english")}</p></div>
<div class="dd-width"><label><span>Beam width <output name="width">${WIDTHS[START.k]}</output></span>
<input type="range" name="k" min="0" max="${WIDTHS.length - 1}" step="1" value="${START.k}" aria-valuetext="${WIDTHS[START.k]}" disabled></label>
<p class="dd-ticks" aria-hidden="true">${WIDTHS.map((w, k) => `<span style="left:${((100 * k) / (WIDTHS.length - 1)).toFixed(2)}%">${w}</span>`).join("")}</p>
${chart("logp", "Mean total score", logp, -18.6, -14.4, 1)}
${chart("bleu", "BLEU", bleu, 19.5, 23.1, 1)}</div>
<p class="dd-ring">The ringed dot. Select another dot to read its translation.</p>
<div class="dd-follow" data-part="follow" aria-live="polite">${followedHtml(shown(followed, START.rule, START.k))}</div>`;
}

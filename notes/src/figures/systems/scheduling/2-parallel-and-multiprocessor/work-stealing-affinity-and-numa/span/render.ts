// Markup of the size against evenness table, and the still charts of the same
// sixteen programs.

import { count } from "#lib/format.ts";
import { deepest, shapes } from "../draw.ts";
import { size } from "../steal.ts";
import { CUTS, PIECES, RUNS, WORKERS, mean, once, sweep, tree, type Rule } from "./model.ts";

const W = 344;
const H = 170;
export const ratio = (cut: number): string => `${Math.round(cut * 100)} : ${Math.round(100 - cut * 100)}`;

export function treeSvg(pieces: number, cut: number, rule: Rule = "oldest"): string {
  const t = tree(pieces, cut);
  const r = once(pieces, cut, rule);
  const row = Math.min(20, H / (deepest(t) + 1));
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="The tree of ${count(pieces)} pieces cut ${ratio(cut)}, coloured by the worker that ran each call">${shapes(t, W, row, (c) => `sp-w${r.by[c]}`)}</svg>`;
}

export function sayHtml(pieces: number, cut: number, rule: Rule = "oldest"): string {
  const r = once(pieces, cut, rule);
  const s = size(tree(pieces, cut));
  const how = rule === "newest" ? ", thieves taking the newest" : "";
  return `<span>${count(pieces)} pieces, cut ${ratio(cut)}, ${deepest(tree(pieces, cut)) + 1} levels deep${how}. This run took <b>${count(r.steals.length)}</b> steals in <b>${count(r.attempts)}</b> tries.</span> <span class="sp-sum">${count(s.work)} calls and joins + ${count(r.attempts)} tries = ${WORKERS} workers × ${count(r.ticks)} ticks</span>`;
}

/** `seen` holds the programs whose number is shown, as "row col". */
export function tableHtml(seen: Set<string>, now: string | null, live: boolean): string {
  const head = PIECES.map((p) => `<th scope="col">${count(p)}</th>`).join("");
  const rows = CUTS.map((cut, i) => {
    const cells = PIECES.map((p, j) => {
      const key = `${i} ${j}`;
      const known = seen.has(key) ? count(Math.round(mean(p, cut).attempts)) : "?";
      return `<td><button type="button" data-at="${key}" aria-pressed="${key === now}"${live ? "" : " disabled"} aria-label="${count(p)} pieces, cut ${ratio(cut)}: ${known === "?" ? "run it" : `${known} tries`}">${known}</button></td>`;
    }).join("");
    return `<tr><th scope="row">${ratio(cut)}</th>${cells}</tr>`;
  }).join("");
  return `<table><thead><tr><th scope="col">cut \\ pieces</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

export function render(): string {
  const all = new Set(CUTS.flatMap((_, i) => PIECES.map((__, j) => `${i} ${j}`)));
  return `<div data-part="tree">${treeSvg(64, 0.5)}</div>
<p class="sp-say" data-part="say" aria-live="polite">${sayHtml(64, 0.5)}</p>
<div data-part="table">${tableHtml(new Set(["0 0"]), "0 0", false)}</div>
<p class="sp-key">The table counts tries, with or without a find, as the mean of ${RUNS} runs. The tree is one of them, coloured by worker: ${["blue", "orange", "green", "purple"].map((c, i) => `<i class="sp-k${i}"></i><span class="sp-sr">${c}</span>`).join("")}</p>
<noscript>${tableHtml(all, null, false)}</noscript>`;
}

/** Two log-log plots of the mean number of tries, against work and against span. */
export function chartsHtml(): string {
  const points = sweep();
  const w = 340, h = 262, left = 34, right = 56, top = 24, bottom = 50;
  const y = (v: number) => top + (h - top - bottom) * (1 - Math.log(v / 20) / Math.log(600 / 20));
  const panel = (title: string, axis: string, of: (p: (typeof points)[number]) => number, lo: number, hi: number, ticks: number[]) => {
    const x = (v: number) => left + (w - left - right) * (Math.log(v / lo) / Math.log(hi / lo));
    const grid = [30, 100, 300].map((v) => `<path class="sp-grid" d="M${left} ${y(v).toFixed(1)}H${w - right}"/><text class="sp-y" x="${left - 6}" y="${(y(v) + 4).toFixed(1)}">${v}</text>`).join("");
    const base = `<path class="sp-axis" d="M${left} ${h - bottom}H${w - right}"/><text x="0" y="12">tries</text><text class="sp-x" x="${(left + w - right) / 2}" y="${h - 14}">${axis}</text>${ticks.map((v) => `<text class="sp-x" x="${x(v).toFixed(1)}" y="${h - bottom + 16}">${count(v)}</text>`).join("")}`;
    const marks = CUTS.map((cut, i) => {
      const own = points.filter((p) => p.cut === cut);
      const line = `<path class="sp-line" d="M${own.map((p) => `${x(of(p)).toFixed(1)} ${y(p.attempts).toFixed(1)}`).join("L")}"/>`;
      const end = own.at(-1)!;
      return `${line}${own.map((p) => mark(i, x(of(p)), y(p.attempts))).join("")}<text class="sp-name" x="${(x(of(end)) + 8).toFixed(1)}" y="${(y(end.attempts) + 7).toFixed(1)}">${ratio(cut)}</text>`;
    }).join("");
    return `<figure><figcaption>${title}</figcaption><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${title}">${grid}${base}${marks}</svg></figure>`;
  };
  return panel("Tries against work", "calls and joins in all, log scale", (p) => p.work, 170, 13500, [300, 1000, 3000, 10000]) + panel("The same tries against span", "calls and joins on the longest chain, log scale", (p) => p.span, 11, 450, [20, 50, 100, 200, 400]);
}

/** A shape per cut, since the colours stand for workers elsewhere. */
function mark(i: number, x: number, y: number): string {
  const [a, b] = [x.toFixed(1), y.toFixed(1)];
  if (i === 0) return `<circle class="sp-dot" cx="${a}" cy="${b}" r="4"/>`;
  if (i === 1) return `<rect class="sp-dot" x="${(x - 3.6).toFixed(1)}" y="${(y - 3.6).toFixed(1)}" width="7.2" height="7.2"/>`;
  if (i === 2) return `<path class="sp-dot" d="M${a} ${(y - 5).toFixed(1)}l4.8 8.4h-9.6z"/>`;
  return `<path class="sp-cross" d="M${(x - 4).toFixed(1)} ${(y - 4).toFixed(1)}l8 8m0-8l-8 8"/>`;
}

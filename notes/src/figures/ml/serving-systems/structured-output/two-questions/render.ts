// The tree of first tokens and the words they lead to. A branch is as thick
// as the share of the output that goes through it. The branches are drawn in
// an SVG stretched to the figure's width; every label is HTML on top of it.

import { esc } from "#lib/format.ts";
import type { Branch, Drawing, Leaf } from "./model.ts";

/** 0 asks "can it be finished?", 1 asks "would the model finish it?". In between, the figure is moving. */
export type Mix = number;
export const QUESTIONS = ["can it be finished?", "would the model finish it?"] as const;

/** Row height, and the thickness of a branch that carries everything, in rem. */
export const ROW = 3.3;
const FULL = 2.8;
/** Where the columns begin and end, in percent of the width. */
const X = { root: 1.2, node: 17, out: 62, leaf: 73 };

export const percent = (x: number): string => {
  const v = x * 100;
  if (v >= 99.5 && v < 100) return `${Math.min(99.9, Number(v.toFixed(1)))}%`;
  if (v >= 9.95 || v === 0) return `${v.toFixed(0)}%`;
  if (v >= 0.95) return `${v.toFixed(1)}%`;
  return v >= 0.0005 ? `${Number(v.toPrecision(1))}%` : "~0%";
};

const round2 = (n: number): string => {
  const p = 10 ** (Math.floor(Math.log10(n)) - 1);
  return (Math.round(n / p) * p).toLocaleString("en-US");
};
/** A chance in words: a percentage, or one in so many. */
export const chance = (c: number): string => (c >= 0.01 ? percent(c) : 1 / c >= 1e6 ? `1 in ${Number((1 / c / 1e6).toPrecision(2))} million` : `1 in ${round2(1 / c)}`);

const piece = (t: string): string => esc(t.replace(/▁/g, "␣"));
const mix = (o: { masked: number; exact: number }, t: Mix): number => o.masked + (o.exact - o.masked) * t;

interface Placed { branch: Branch; y: number; leaves: { leaf: Leaf; y: number }[] }
function place(d: Drawing): { rows: Placed[]; other: number | null; height: number } {
  let y = 0;
  const rows = d.branches.map((branch) => {
    const leaves = branch.leaves.map((leaf) => ({ leaf, y: y++ * ROW + ROW / 2 }));
    return { branch, leaves, y: (leaves[0].y + leaves.at(-1)!.y) / 2 };
  });
  const small = Math.max(d.other.masked, d.other.exact) >= 0.005;
  const other = small ? y * ROW + 0.8 : null;
  return { rows, other, height: y * ROW + (small ? 1.7 : 0) };
}

/** A band between two places, given the middle of each end and its thickness. */
const band = (x0: number, y0: number, x1: number, y1: number, h: number): string => {
  const m = (x0 + x1) / 2;
  const t = Math.max(h, 0.045) / 2;
  const f = (v: number) => v.toFixed(3);
  return `M${x0} ${f(y0 - t)}C${m} ${f(y0 - t)} ${m} ${f(y1 - t)} ${x1} ${f(y1 - t)}V${f(y1 + t)}C${m} ${f(y1 + t)} ${m} ${f(y0 + t)} ${x0} ${f(y0 + t)}Z`;
};

export function branchesSvg(d: Drawing, t: Mix): string {
  const { rows, other, height } = place(d);
  const total = FULL * (d.branches.reduce((s, b) => s + mix(b, t), 0) + (other === null ? 0 : mix(d.other, t)));
  const mid = Math.max(...rows.flatMap((r) => r.leaves.map((l) => l.y + ROW / 2))) / 2;
  let at = mid - total / 2;
  const out: string[] = [`<path class="tq-root" d="M0 ${(mid - FULL / 2).toFixed(3)}H${X.root}V${(mid + FULL / 2).toFixed(3)}H0Z"/>`];
  for (const { branch, y, leaves } of rows) {
    const h = mix(branch, t) * FULL;
    out.push(`<path d="${band(X.root, at + h / 2, X.node, y, h)}"/>`, `<path class="tq-pale" d="${band(X.node, y, X.out, y, h)}"/>`);
    at += h;
    let from = y - h / 2;
    for (const { leaf, y: to } of leaves) {
      const w = mix(leaf, t) * FULL;
      out.push(`<path d="${band(X.out, from + w / 2, X.leaf, to, w)}"/>`);
      from += w;
    }
  }
  if (other !== null) {
    const h = mix(d.other, t) * FULL;
    out.push(`<path class="tq-pale" d="${band(X.root, at + h / 2, X.node, other, h)}"/>`, `<path class="tq-pale" d="${band(X.node, other, X.leaf, other, h)}"/>`);
  }
  return `<svg viewBox="0 0 100 ${height.toFixed(3)}" preserveAspectRatio="none" aria-hidden="true">${out.join("")}</svg>`;
}

export function labelsHtml(d: Drawing, t: Mix): string {
  const { rows, other } = place(d);
  const exact = t >= 0.5;
  const share = (o: { masked: number; exact: number }) => percent(exact ? o.exact : o.masked);
  const out: string[] = [];
  for (const { branch: b, y, leaves } of rows) {
    out.push(
      `<li class="tq-node" style="top:${y}rem"><b>${piece(b.piece)}</b><span>${percent(b.p)} × <i>${exact ? chance(b.c) : "yes"}</i></span></li>`,
      ...leaves.map(({ leaf: l, y: at }) => `<li class="tq-leaf" style="top:${at}rem">${l.rest.length ? `<span class="tq-rest">then ${l.rest.map(piece).join(" ")}</span>` : ""}<b>${esc(l.word)}</b> <output>${share(l)}</output></li>`),
    );
  }
  if (other !== null) out.push(`<li class="tq-leaf tq-other" style="top:${other}rem">others <output>${share(d.other)}</output></li>`);
  return out.join("");
}

export function resultHtml(d: Drawing, t: Mix): string {
  const key = t >= 0.5 ? "exact" : "masked";
  const [first, second] = [...d.totals].sort((a, b) => b[key] - a[key]);
  const say = (w: Drawing["totals"][number]) => `<b>${esc(w.word)}</b> ${percent(w[key])}`;
  return `${say(first)}${second[key] >= 0.005 ? `, then ${say(second)}` : ""}. The author wrote <b>${esc(d.word)}</b>.`;
}

/** The last words of the sentence, to name the places by. */
export const place3 = (d: Drawing): string => d.ctx.split(" ").slice(-2).join(" ");

const sentence = (d: Drawing): string => `… ${esc(d.ctx.slice(d.ctx.indexOf(" ") + 1))} <span class="tq-gap">?</span>`;

export const height = (d: Drawing): string => `${place(d).height}rem`;

export function render(drawings: Drawing[], at = 0): string {
  const d = drawings[at];
  const places = drawings.map((x, i) => `<button type="button" name="place" value="${i}" aria-pressed="${i === at}" disabled>… ${esc(place3(x))}</button>`).join("");
  const questions = QUESTIONS.map((q, i) => `<button type="button" name="question" value="${i}" aria-pressed="${i === 0}" disabled>${q[0].toUpperCase()}${q.slice(1)}</button>`).join("");
  return `<div class="tq-places" role="group" aria-label="Four places in the Go blog">${places}</div>
<p class="tq-ctx" data-part="ctx">${sentence(d)}</p>
<div class="tq-ask" role="group" aria-label="What is asked of each token">${questions}</div>
<p class="tq-heads"><span>next token (␣ begins a word)<small>model’s own probability × answer</small></span><span>word<small>share, rescaled</small></span></p>
<div class="tq-tree" data-part="tree" style="height:${height(d)}"><div data-part="branches">${branchesSvg(d, 0)}</div><ul class="tq-labels" data-part="labels">${labelsHtml(d, 0)}</ul></div>
<p class="tq-result" data-part="result" aria-live="polite">${resultHtml(d, 0)}</p>`;
}

export { sentence as sentenceHtml };

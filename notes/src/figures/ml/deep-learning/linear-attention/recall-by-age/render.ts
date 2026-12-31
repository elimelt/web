// Two charts with the same axes: every pair with a key of its own, and 16 keys written again and again.

import { LONGEST, RULES, SETTINGS, START, WRITES, curve, overall, type Rule, type Setting } from "./model.ts";

const W = 320;
const H = 224;
const L = 36;
const R = 8;
const T = 24;
const B = 38;

export const NAMES: Record<Rule, string> = { sum: "sum", decay: "sum with decay", delta: "delta rule" };
const TITLES: Record<Setting, string> = { own: "Every pair has its own key", reused: "16 keys, rewritten at random" };

const f = (v: number): string => v.toFixed(1);
const x = (age: number): number => L + (age / LONGEST) * (W - L - R);
const y = (share: number): number => T + (1 - share) * (H - T - B);
export const percent = (v: number): string => `${Math.round(v * 100)}%`;

export function lines(s: Setting, step: number): string {
  return RULES.map((r) => {
    const c = curve(s, step, r);
    const path = c.map((p, i) => `${i ? "L" : "M"}${f(x(p.age))} ${f(y(p.share))}`).join("");
    return `<g class="la-${r}"><path class="la-line" d="${path}"/>${c.map((p) => `<circle class="la-dot" cx="${f(x(p.age))}" cy="${f(y(p.share))}" r="2.6"/>`).join("")}</g>`;
  }).join("");
}

export const totals = (s: Setting, step: number): string =>
  `${s === "own" ? "Of all pairs" : "Of the keys’ last values"}: ${RULES.map((r) => `<span class="la-${r}">${NAMES[r]} <b>${percent(overall(s, step, r))}</b></span>`).join(", ")}`;

const chart = (s: Setting): string => `<div><p class="la-title">${TITLES[s]}</p>
<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
${[0, 0.5, 1].map((v) => `<path class="la-grid" d="M${L} ${f(y(v))}H${W - R}"/><text class="la-tick" x="${L - 5}" y="${f(y(v) + 4)}" text-anchor="end">${v * 100}%</text>`).join("")}
${[0, 32, 64, 96, 128].map((v) => `<text class="la-tick" x="${f(x(v))}" y="${H - B + 17}" text-anchor="${v === 128 ? "end" : "middle"}">${v}</text>`).join("")}
<text class="la-tick" x="${f((L + W - R) / 2)}" y="${H - 5}" text-anchor="middle">writes since the pair was stored</text><text class="la-tick" x="${L}" y="12">recalled</text>
<g data-part="lines-${s}">${lines(s, START)}</g></svg>
<p class="la-totals" data-part="totals-${s}">${totals(s, START)}</p></div>`;

const key = RULES.map((r) => `<li class="la-${r}"><svg viewBox="0 0 30 10" width="30" height="10" aria-hidden="true"><path class="la-line" d="M0 5H30"/><circle class="la-dot" cx="15" cy="5" r="2.6"/></svg>${NAMES[r]}</li>`).join("");

export const render = (): string => `<div class="la-top"><ul class="la-key">${key}</ul>
<label class="la-slider"><span>Pairs written <output name="writes">${WRITES[START]}</output></span><input type="range" name="step" min="0" max="${WRITES.length - 1}" step="1" value="${START}" aria-valuetext="${WRITES[START]} pairs written" disabled></label></div>
<div class="la-pair">${SETTINGS.map(chart).join("")}</div>`;

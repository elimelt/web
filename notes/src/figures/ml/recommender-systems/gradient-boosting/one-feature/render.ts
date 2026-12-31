// Markup of the one-feature figure. Data: one-feature.json, from one_feature.py.

import { count } from "#lib/format.ts";
import data from "../../../../../../content/ml/recommender-systems/gradient-boosting-experiments/one-feature.json" with { type: "json" };
import { fit, sigmoid, type Bins } from "./model.ts";

export const bins: Bins = { n: data.n, liked: data.liked };
export const reference = data.reference as Record<string, { loss: number; p: number[] }>;
export const RATES = [1, 0.3, 0.1];
export const MOST = 60;
export const FIRST = { trees: 10, rate: 0.3 };

const N = bins.n.length;
const [LOW, HIGH] = [0.2, 1];
const EDGE = 2400; // the error panel's half height, in ratings
const top = (p: number): number => (100 * (HIGH - p)) / (HIGH - LOW);
const left = (bin: number): number => (100 * bin) / N;
const pc = (x: number): string => `${+x.toFixed(2)}%`;
const at = (rating: number): string => pc((100 * (rating - data.low)) / (data.width * N));
const signed = (x: number): string => `${x < 0 ? "−" : "+"}${Math.abs(x).toFixed(3)}`;

const TICKS = [3, 3.5, 4, 4.5, 5];
const dots = bins.n.map((n, i) => {
  const size = 4 + 11 * Math.sqrt(n / Math.max(...bins.n));
  return `<i style="left:${pc(left(i + 0.5))};top:${pc(top(bins.liked[i] / n))};width:${size.toFixed(1)}px;height:${size.toFixed(1)}px"></i>`;
}).join("");

export function drawing(trees: number, rate: number): { fit: string; errors: string; says: string } {
  const f = fit(bins, trees, rate);
  const path = f.scores.map((s, i) => `${i ? "V" : `M0 `}${top(sigmoid(s)).toFixed(2)}H${left(i + 1).toFixed(2)}`).join("");
  const bars = f.errors.map((e, i) => {
    const y = 50 - (50 * e) / EDGE;
    return `<rect x="${(left(i) + 0.5).toFixed(2)}" width="${(100 / N - 1).toFixed(2)}" y="${Math.min(y, 50).toFixed(2)}" height="${Math.abs(y - 50).toFixed(2)}"/>`;
  }).join("");
  const cut = left(f.next.cut + 1);
  return {
    fit: `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/></svg>`,
    errors: `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="100" y1="50" y2="50"/>${bars}</svg>
<b class="b1-cut" style="left:${pc(cut)}"></b>`,
    says: `After ${trees} ${trees === 1 ? "tree" : "trees"}, the log loss is <b>${f.loss.toFixed(4)}</b>. The next tree splits at a mean of <b>${(data.low + data.width * (f.next.cut + 1)).toFixed(1)}</b>, with leaf values <b>${signed(f.next.left)}</b> and <b>${signed(f.next.right)}</b>.`,
  };
}

export function render(): string {
  const d = drawing(FIRST.trees, FIRST.rate);
  return `<div class="b1-controls"><label><span>Trees <output data-part="shown">${FIRST.trees}</output></span><input type="range" name="trees" min="0" max="${MOST}" value="${FIRST.trees}" disabled></label>
<fieldset><legend>Learning rate</legend>${RATES.map((r) => `<label><input type="radio" name="rate" value="${r}"${r === FIRST.rate ? " checked" : ""} disabled>${r}</label>`).join("")}</fieldset></div>
<p class="b1-head"><span class="b1-data">Share of 4 and 5 stars</span> and <span class="b1-model">the model's probability</span></p>
<div class="b1-plot b1-main">${[1, 0.8, 0.6, 0.4, 0.2].map((p) => `<span class="b1-y" style="top:${pc(top(p))}">${p * 100}%</span>`).join("")}<div class="b1-dots">${dots}</div><div data-part="fit">${d.fit}</div></div>
<p class="b1-head"><span class="b1-error">Sum of label minus prediction</span>, with the next tree's split</p>
<div class="b1-plot b1-errors">${[2000, 0, -2000].map((e) => `<span class="b1-y" style="top:${pc(50 - (50 * e) / EDGE)}">${e < 0 ? "−" : ""}${count(Math.abs(e))}</span>`).join("")}<div data-part="errors">${d.errors}</div></div>
<div class="b1-axis">${TICKS.map((t) => `<span style="left:${at(t)}">${t}</span>`).join("")}</div>
<p class="b1-x">Reader's mean past rating</p>
<p class="b1-says" data-part="says" aria-live="polite">${d.says}</p>`;
}

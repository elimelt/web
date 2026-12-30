// Markup: a row per experiment, pale where p is below 0.05, a mark where the
// chosen looks first see it.

import { RUNS } from "../walk.ts";
import { PLANS, START, low, stop } from "./model.ts";

export interface View {
  marks: string;
  looks: string;
  stopped: number;
  chance: string;
}

export function view(every: number): View {
  const at = low.map((row) => stop(row, every));
  let looks = "";
  if (every >= 500) for (let x = every / 100; x < 100; x += every / 100) looks += `M${x - 0.5} 0V100`;
  return {
    marks: at.map((i, row) => (i < 0 ? "" : `M${i - 0.35} ${row}h1.7v1h-1.7z`)).join(""),
    looks,
    stopped: at.filter((i) => i >= 0).length,
    chance: `${((PLANS.find((p) => p.every === every)?.chance ?? 0) * 100).toFixed(1)}%`,
  };
}

const pale = low
  .map((row, y) => {
    let d = "";
    for (let i = 0; i < row.length; i++) {
      if (!row[i]) continue;
      let j = i;
      while (row[j + 1]) j++;
      d += `M${i} ${y + 0.1}h${j - i + 1}v.8h-${j - i + 1}z`;
      i = j;
    }
    return d;
  })
  .join("");

export function render(): string {
  const v = view(START);
  const choice = PLANS.map((p) => `<label><input type="radio" name="every" value="${p.every}"${p.every === START ? " checked" : ""} disabled><span>${p.words}</span></label>`).join("");
  return `<fieldset class="mp-choice"><legend>Look at the p-value</legend>${choice}</fieldset>
<p class="mp-count">The chance to find a winner is <b><output data-part="chance">${v.chance}</output></b>. Of the ${RUNS} simulated experiments below, <b><output data-part="stopped">${v.stopped}</output></b> do.</p>
<div class="mp-plot" role="img" aria-label="${RUNS} experiments between identical versions, one row each, with a mark where the test first finds a difference"><svg viewBox="0 0 100 ${RUNS}" preserveAspectRatio="none" aria-hidden="true"><path class="mp-rows" d="${low.map((_, i) => `M0 ${i + 0.1}h100v.8h-100z`).join("")}"/><path class="mp-looks" data-part="looks" d="${v.looks}"/><path class="mp-pale" d="${pale}"/><path class="mp-mark" data-part="marks" d="${v.marks}"/></svg></div>
<div class="mp-axis" aria-hidden="true"><span>0</span><span>5,000 sales</span><span>10,000</span></div>
<p class="mp-key">One row is one experiment. They are sorted by when p first falls below 0.05.</p>
<p class="mp-key"><span class="mp-swatch pale"></span>p is below 0.05 at this moment <span class="mp-swatch mark"></span>the test stops here and names a winner</p>`;
}

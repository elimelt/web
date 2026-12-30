// Markup: two rows of questions, two counters, and a hundred equally likely
// results for two prompts that are equally good.

import { MOST, QUESTIONS, RIGHT_BEFORE, cells, luck, replays } from "./model.ts";

const signed = (x: number): string => (x > 0 ? `+${x}` : x < 0 ? `−${-x}` : "0");

function row(which: "old" | "new", fixed: number, broke: number): string {
  const marks = cells(fixed, broke)
    .map((c, i) => {
      const right = which === "old" ? c === "kept" || c === "broke" : c === "kept" || c === "fixed";
      return `<rect class="pl-${c} ${right ? "pl-right" : "pl-miss"}" x="${i * 12 + 1.5}" y="1.5" width="9" height="19" rx="1.5"/>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${QUESTIONS * 12} 22" aria-hidden="true">${marks}</svg>`;
}

const head = (name: string, right: number): string => `<p class="pl-head"><span>${name} prompt</span><b>${right} right</b></p>`;

export function rowsHtml(fixed: number, broke: number): string {
  return head("Old", RIGHT_BEFORE) + row("old", fixed, broke) + row("new", fixed, broke) + head("New", RIGHT_BEFORE + fixed - broke);
}

// The plot runs from MOST broken to MOST fixed; stacks of three dots a row.
const W = 660;
const H = 168;
const D = 9.6;
const LOW = -MOST - 1;
const x = (net: number): number => ((net - LOW) / (2 * MOST + 2)) * W;

export function dotsHtml(fixed: number, broke: number): string {
  const net = fixed - broke;
  const stack = new Map<number, number>();
  const dots = (fixed + broke ? replays(fixed + broke) : [])
    .map((v) => {
      const at = stack.get(v) ?? 0;
      stack.set(v, at + 1);
      const wide = 3;
      const cx = x(v) + ((at % wide) - (wide - 1) / 2) * D;
      const cy = H - 6 - Math.floor(at / wide) * D;
      return `<circle class="${v >= net ? "pl-lucky" : "pl-dull"}" cx="${cx.toFixed(1)}" cy="${cy}" r="4"/>`;
    })
    .join("");
  const left = x(net - 1);
  const side = net > 9 ? "pl-flip" : "";
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="pl-zero" d="M${x(0)} 0V${H}"/><path class="pl-mark" d="M${left} 0V${H}"/><path class="pl-base" d="M0 ${H - 0.5}H${W}"/>${dots}</svg>
<span class="pl-here ${side}" style="left:${((left / W) * 100).toFixed(2)}%">${signed(net)} or better</span>`;
}

export function verdict(fixed: number, broke: number): string {
  if (!fixed && !broke) return "The prompts agree on every question, so this test shows no difference.";
  const p = 100 * luck(fixed, broke);
  const often = p >= 99.5 ? "nearly all" : p < 0.5 ? "fewer than 1 in 200" : `<b class="pl-n">${Math.round(p)}</b> of 100`;
  return `If the prompts are equally good, a result at least this favourable occurs in ${often} tests.`;
}

const counter = (name: string, word: string, value: number): string =>
  `<span class="pl-count pl-c-${name}">${word} <button type="button" data-step="${name} -1" aria-label="${word}: one fewer" disabled>−</button><output data-part="${name}">${value}</output><button type="button" data-step="${name} 1" aria-label="${word}: one more" disabled>+</button></span>`;

// Net changes under the plot, each below its own stack of dots.
const TICKS = [-20, -10, 0, 10, 20];
const axis = TICKS.map((t) => `<span style="left:${((x(t) / W) * 100).toFixed(2)}%">${signed(t)}</span>`).join("");

export function render(fixed = 12, broke = 7): string {
  return `<div data-part="rows">${rowsHtml(fixed, broke)}</div>
<p class="pl-key">Each column is one of 50 questions: filled if answered right, empty if wrong.</p>
<div class="pl-counts">${counter("broke", "Broken", broke)}${counter("fixed", "Fixed", fixed)}</div>
<p class="pl-ask">Results to expect if the prompts are equally good and a fair coin decides each question they disagree on (each dot is 1 test in 100):</p>
<div class="pl-plot" data-part="dots">${dotsHtml(fixed, broke)}</div>
<div class="pl-axis" aria-hidden="true">${axis}</div>
<p class="pl-unit">Right answers gained or lost</p>
<p class="pl-verdict" data-part="verdict" aria-live="polite">${verdict(fixed, broke)}</p>`;
}

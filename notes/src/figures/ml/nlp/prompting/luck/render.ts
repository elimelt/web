// Markup: two rows of questions, two counters, and a hundred replays in which
// nothing separates the prompts but coin tosses.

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

export function rowsHtml(fixed: number, broke: number): string {
  const after = RIGHT_BEFORE + fixed - broke;
  return `<span class="pl-name">Old</span>${row("old", fixed, broke)}<b>${RIGHT_BEFORE} right</b>
<span class="pl-name">New</span>${row("new", fixed, broke)}<b>${after} right</b>`;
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
<span class="pl-here ${side}" style="left:${((left / W) * 100).toFixed(2)}%">yours, ${signed(net)}, or better</span>`;
}

export function verdict(fixed: number, broke: number): string {
  if (!fixed && !broke) return "The prompts never disagree, so these questions can't tell them apart.";
  const p = 100 * luck(fixed, broke);
  const often = p >= 99.5 ? "Nearly all" : p < 0.5 ? "Fewer than 1 in 200" : `<b class="pl-n">${Math.round(p)}</b> of the 100`;
  return `${often} come out at least as good as yours, by luck alone.`;
}

const counter = (name: string, word: string, value: number): string =>
  `<span class="pl-count pl-c-${name}"><button type="button" data-step="${name} -1" aria-label="One fewer ${word}" disabled>−</button><output data-part="${name}">${value}</output><button type="button" data-step="${name} 1" aria-label="One more ${word}" disabled>+</button> ${word}</span>`;

export function render(fixed = 12, broke = 7): string {
  return `<div class="pl-rows" data-part="rows">${rowsHtml(fixed, broke)}</div>
<div class="pl-counts">${counter("broke", "broken", broke)}${counter("fixed", "fixed", fixed)}</div>
<p class="pl-ask">A hundred replays with two equally good prompts, where a coin decides each question they disagree on:</p>
<div class="pl-plot" data-part="dots">${dotsHtml(fixed, broke)}</div>
<div class="pl-axis"><span>more broken</span><span style="left:50%">no change</span><span>more fixed</span></div>
<p class="pl-verdict" data-part="verdict" aria-live="polite">${verdict(fixed, broke)}</p>`;
}

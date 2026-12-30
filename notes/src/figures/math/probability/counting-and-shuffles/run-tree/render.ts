// The tree of runs on the left, each run's end joined to the order it leaves
// the cards in, and one square per run beside each order.

import { ORDERS, START, runs, tally, type Sets } from "./model.ts";

export const FIRST = "213";

const W = 360;
const TOP = 26;
const HIGH = 276;
const X = [18, 74, 136, 176];
const LABEL = 262;
export const SQUARE = 12;
const SQUARES = 292;

const spaced = (order: string): string => [...order].join(" ");

/** The drawing without its frame. `chosen` is the order whose runs stand out. */
export function drawing(sets: Sets, chosen: string): string {
  const list = runs(sets);
  const t = tally(sets);
  const gap = HIGH / list.length;
  const y = (i: number): number => TOP + (i + 0.5) * gap;
  const rowY = (o: number): number => TOP + ((o + 0.5) * HIGH) / 6;

  // Nodes: one for every different beginning of a run, halfway down its runs.
  const lines: string[] = [];
  const over: string[] = [];
  const nodes: string[] = [];
  const middle = (from: number, count: number): number => (y(from) + y(from + count - 1)) / 2;
  const size = (depth: number): number => sets.slice(depth).reduce((n, s) => n * s.length, 1);
  for (let depth = 0; depth <= 3; depth++) {
    const step = size(depth);
    for (let i = 0; i < list.length; i += step) {
      const here = list.slice(i, i + step);
      const lit = here.some((r) => r.states[3] === chosen);
      const at = middle(i, step);
      if (depth) {
        const up = size(depth - 1);
        const from = middle(i - (i % up), up);
        const left = X[depth - 1] + 16;
        const right = depth === 3 ? X[3] : X[depth] - 16;
        (lit ? over : lines).push(`<path${lit ? ' class="lit"' : ""} d="M${left} ${from.toFixed(1)}L${right} ${at.toFixed(1)}"/>`);
      }
      if (depth < 3) nodes.push(`<text${lit ? ' class="lit"' : ""} x="${X[depth]}" y="${(at + 4).toFixed(1)}">${spaced(here[0].states[depth])}</text>`);
      else {
        const o = ORDERS.indexOf(here[0].states[3]);
        const to = LABEL - 17;
        const bend = (X[3] + to) / 2;
        (lit ? over : lines).push(`<path${lit ? ' class="lit"' : ""} d="M${X[3]} ${at.toFixed(1)}C${bend} ${at.toFixed(1)} ${bend} ${rowY(o).toFixed(1)} ${to} ${rowY(o).toFixed(1)}"/>`);
        nodes.push(`<circle${lit ? ' class="lit"' : ""} cx="${X[3]}" cy="${at.toFixed(1)}" r="2.2"/>`);
      }
    }
  }

  const rows = ORDERS.map((o, k) => {
    const at = rowY(k);
    const lit = o === chosen;
    const squares = Array.from({ length: t.counts[k] }, (_, i) => `<rect x="${SQUARES + i * SQUARE}" y="${at - 5.5}" width="${SQUARE - 1.5}" height="11"/>`).join("");
    return `<g class="rt-order${lit ? " lit" : ""}" data-order="${o}" role="button" tabindex="0" aria-pressed="${lit}" aria-label="${spaced(o)}: ${t.counts[k]} ${t.counts[k] === 1 ? "run" : "runs"}"><rect class="rt-hit" x="${LABEL - 18}" y="${at - 20}" width="${W - LABEL + 18}" height="40"/><text x="${LABEL}" y="${at + 4}">${spaced(o)}</text>${squares}</g>`;
  }).join("");
  const fairX = SQUARES + t.share * SQUARE - 0.75;
  const heads = [
    [X[0], "start"],
    [X[1], "step 1"],
    [X[2], "step 2"],
    [LABEL - 62, "step 3"],
  ].map(([x, s]) => `<text class="rt-head" x="${x}" y="10">${s}</text>`).join("");
  return `${heads}<g class="rt-lines">${lines.join("")}${over.join("")}</g><g class="rt-nodes">${nodes.join("")}</g>${rows}<path class="rt-fair" d="M${fairX.toFixed(2)} ${TOP - 9}V${TOP + HIGH}"/><text class="rt-head rt-share" x="${Math.max(fairX, SQUARES + 14).toFixed(1)}" y="10">fair: ${Number(t.share.toFixed(2))}</text>`;
}

export function verdict(sets: Sets): string {
  const { total, share, fair, counts } = tally(sets);
  const n = `${total} ${total === 1 ? "run" : "runs"}`;
  if (fair) return `<b>${n}, ${share} for each order.</b> Fair.`;
  if (total % 6) return `<b>${n} for 6 orders.</b> ${total} isn't a multiple of 6, so the orders can't all get the same number.`;
  return `<b>${n} for 6 orders.</b> A fair shuffle needs ${share} for each. The counts are ${counts.join(", ")}.`;
}

/** The picks of every run that ends in the chosen order. */
export function picksOf(sets: Sets, chosen: string): string {
  const own = runs(sets).filter((r) => r.states[3] === chosen);
  if (!own.length) return `No run ends in <b>${spaced(chosen)}</b>.`;
  return `Picks that end in <b>${spaced(chosen)}</b>: ${own.map((r) => `<span>${r.picks.join(" ")}</span>`).join(", ")}`;
}

export function render(): string {
  const steps = START.map((set, k) => {
    const boxes = [1, 2, 3].map((j) => `<label><input type="checkbox" name="s${k + 1}${j}"${set.includes(j) ? " checked" : ""} disabled><span>${j}</span></label>`).join("");
    return `<div class="rt-step" role="group" aria-label="Places that step ${k + 1} may pick from"><span>Step ${k + 1}: swap place ${k + 1} with</span><span class="rt-boxes">${boxes}</span></div>`;
  }).join("");
  return `<div class="rt-steps">${steps}</div>
<svg viewBox="0 0 ${W} ${TOP + HIGH}" role="group" aria-label="Every run of the shuffle as a tree, joined to the order of the cards that it ends in" data-part="drawing">${drawing(START, FIRST)}</svg>
<p class="rt-picks" aria-live="polite" data-part="picks">${picksOf(START, FIRST)}</p>
<p class="rt-verdict" aria-live="polite" data-part="verdict">${verdict(START)}</p>`;
}

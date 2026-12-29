// Markup for the piles: one column per history, as wide as the runs that had
// it, split into literals and matches. The rows below spell the history, the
// newest outcome first, so another row splits columns where they stand.

import { count } from "#lib/format.ts";
import { LONGEST, OPENING, RUNS, bestGuessWrong, counterWrong, piles } from "./model.ts";

// The drawing keeps its height: rows get thinner and the bars give way, so the
// text below stays put while the reader steps through.
interface Layout { name: string; left: number; width: number; height: number; row: number }
const ROWS = 130;
const WIDE: Layout = { name: "wide", left: 66, width: 656, height: 260, row: 15 };
const PHONE: Layout = { name: "phone", left: 34, width: 354, height: 245, row: 14 };

const share = (n: number): string => {
  const p = (100 * n) / RUNS;
  return `${p < 1 ? p.toFixed(2) : p.toFixed(1)}%`;
};
const n2 = (x: number) => Number(x.toFixed(2));

function drawing(h: number, layout: Layout): string {
  const row = Math.min(layout.row, ROWS / Math.max(h, 1));
  const g = { ...layout, row, bar: layout.height - 8 - h * row };
  const span = g.width - g.left;
  const scale = span / RUNS;
  const out: string[] = [];
  const rows = g.bar + 8;
  for (let k = 0; k < h; k++) {
    const name = k === 0 ? (g.left > 50 ? "last" : "1") : g.left > 50 ? `${k + 1}${k === 1 ? "nd" : k === 2 ? "rd" : "th"} last` : String(k + 1);
    out.push(`<text class="pl-row" x="${g.left - 6}" y="${n2(rows + (k + 0.5) * g.row + 3.5)}">${name}</text>`);
  }
  let at = 0;
  for (const p of piles(h)) {
    const n = p.literal + p.match;
    const x = g.left + at * scale;
    const w = Math.max(n * scale - (n * scale > 3 ? 1 : 0), 0.3);
    const cut = (g.bar * p.literal) / n;
    const wrong = p.literal < p.match ? "literal" : "match";
    const block = (what: "literal" | "match", y: number, height: number) =>
      height > 0 ? `<rect class="pl-${what}${what === wrong ? " pl-wrong" : ""}" x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(height)}"/>` : "";
    out.push(block("literal", 0, cut), block("match", cut, g.bar - cut));
    if (w > 58) {
      const word = (what: "literal" | "match", y: number, height: number) =>
        height > 17 ? `<text class="${what === wrong ? "pl-on" : ""}" x="${n2(x + 6)}" y="${n2(y + 14)}">${count(p[what])}${w > 90 ? ` ${what === "match" ? "matches" : "literals"}` : ""}</text>` : "";
      out.push(word("literal", 0, cut), word("match", cut, g.bar - cut));
    }
    at += n;
  }
  // The history, drawn as a tree lying on its side: one cell per ending.
  for (let k = 1; k <= h; k++) {
    let from = 0;
    for (const p of piles(k)) {
      const n = p.literal + p.match;
      const w = n * scale;
      const x = g.left + from * scale;
      out.push(`<rect class="pl-cell pl-${p.history[k - 1]}" x="${n2(x)}" y="${n2(rows + (k - 1) * g.row)}" width="${n2(Math.max(w - (w > 3 ? 1 : 0), 0.3))}" height="${n2(g.row - 1)}"/>`);
      if (w > 11) out.push(`<text class="pl-tn" x="${n2(x + w / 2)}" y="${n2(rows + (k - 0.5) * g.row + 3.5)}">${p.history[k - 1]}</text>`);
      from += n;
    }
  }
  return `<svg class="pl-${g.name}" viewBox="0 0 ${g.width} ${g.height}" role="img" aria-label="${readout(h).replace(/<[^>]+>/g, "")}">${out.join("")}</svg>`;
}

export const draw = (h: number): string => drawing(h, WIDE) + drawing(h, PHONE);

export function readout(h: number): string {
  const n = piles(h).length;
  return `${n} pile${n === 1 ? "" : "s"}. Always guessing ${n === 1 ? "the" : "each pile's"} majority is wrong <b>${share(bestGuessWrong(h))}</b> of the time. A 2-bit counter${n === 1 ? "" : " for each"}, learning as it goes: <b>${share(counterWrong(h))}</b>.`;
}

export function render(): string {
  return `<form><fieldset disabled><legend>Outcomes remembered</legend>${Array.from({ length: LONGEST + 1 }, (_, h) => `<label><input type="radio" name="h" value="${h}"${h === OPENING ? " checked" : ""}><span>${h}</span></label>`).join("")}</fieldset></form>
<p class="pl-readout" data-part="readout" aria-live="polite">${readout(OPENING)}</p>
<div data-part="chart">${draw(OPENING)}</div>
<p class="pl-key"><i class="pl-literal"></i> literal <i class="pl-match"></i> match <i class="pl-both"></i> solid: the minority. Column width: how many of the ${count(RUNS)} runs had that history. T taken, N not taken.</p>`;
}

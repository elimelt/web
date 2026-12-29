// Markup for the rulings figure. Choosing "works" or "fails" opens a panel by
// CSS alone; the script only lets the reader change the input.

import { esc } from "#lib/format.ts";
import { PROBLEMS, parse, run, type Item, type Problem, type Run } from "./model.ts";

const PITCH = 36;
const SIZE = 29;
const TOP = 26;

const num = (x: number): string => (Number.isInteger(x) ? `${x}` : x.toFixed(1)).replace("-", "−");
const show = (x: Item): string => (typeof x === "number" ? num(x) : x);
const at = (i: number): number => i * PITCH + PITCH / 2;

/** A window in a sentence: its letters, or its numbers. */
const words = (r: Run, [a, b]: [number, number], mark = ""): string => {
  const numbers = typeof r.items[0] === "number";
  const w = r.items.slice(a, b + 1).map(show).join(numbers ? ", " : "");
  return `<span${w.length < 20 ? ' class="wr-whole"' : ""}>${mark}<b${numbers ? "" : ' class="wr-letters"'}>${esc(w)}</b></span>`;
};

export function gridSvg(p: Problem, r: Run): string {
  const n = r.items.length;
  if (!n) return "";
  const side = n * PITCH;
  const seen = new Set(r.path.map((c) => c.join()));
  const heads = r.items.map((x, i) => `<text class="wr-head" x="${at(i)}" y="15">${esc(show(x))}</text>`).join("");
  const line = r.path.map(([l, c]) => `${at(c)},${TOP + at(l)}`).join(" ");
  let cells = "";
  for (let l = 0; l < n; l++) {
    for (let c = l; c < n; c++) {
      const cls = `${r.good[l][c] ? "wr-good" : "wr-bad"}${seen.has(`${l},${c}`) ? " wr-seen" : ""}`;
      const text = num(r.measure[l][c]);
      const [x, y] = [at(c), TOP + at(l)];
      cells += `<g class="${cls}"><rect x="${x - SIZE / 2}" y="${y - SIZE / 2}" width="${SIZE}" height="${SIZE}" rx="3"/><text x="${x}" y="${y + 4.5}"${text.length > 3 ? ' class="wr-long"' : ""}>${text}</text></g>`;
    }
  }
  const [ml, mc] = r.missed ?? [0, 0];
  const ring = r.missed ? `<rect class="wr-ring" x="${at(mc) - PITCH / 2 + 1}" y="${TOP + at(ml) - PITCH / 2 + 1}" width="${PITCH - 2}" height="${PITCH - 2}" rx="5"/>` : "";
  const label = `Every window of ${r.items.map(show).join(" ")}. The loop looks at ${r.path.length} of ${(n * (n + 1)) / 2}.`;
  return `<svg width="${side}" height="${side + TOP}" viewBox="0 0 ${side} ${side + TOP}" role="img" aria-label="${esc(label)}">${heads}<polyline class="wr-path" points="${line}"/>${cells}${ring}</svg>`;
}

export function answersHtml(p: Problem, r: Run): string {
  if (!r.items.length) return "Nothing to search.";
  const loop = `The loop finds <b>${r.found ?? "nothing"}</b>`;
  if (!r.missed) return p.works ? `${loop}, and so does trying every window.` : `${loop}, which is right for this input.`;
  const why = !r.lost ? "" : p.longest ? ` It dropped that start when the window was ${words(r, r.lost)}.` : ` It never tried that start, because it was still waiting for ${words(r, r.lost)} to pass.`;
  return `${loop}. The ${p.longest ? "longest" : "shortest"} is ${words(r, r.missed, '<i class="wr-k-ring"></i>')}, with length <b>${r.best}</b>.${why}`;
}

function panel(p: Problem): string {
  const r = run(p, parse(p, p.opening) as Item[]);
  const field = `<label class="wr-field" hidden><span>${p.works ? "Try to break it" : "Change it"}</span><input type="text" name="items" value="${esc(p.opening.replace(/-/g, "−"))}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="60"></label>`;
  const verdict = p.works ? "works." : "fails.";
  // "It fails." stands when a phrase in the text opened the panel, and where no style sheet is read.
  const lead = `<b><span class="wr-yes" hidden>Right, it ${verdict}</span><span class="wr-no" hidden>No, it ${verdict}</span><span class="wr-told">It ${verdict}</span></b>`;
  return `<div class="wr-panel"><div class="wr-grid" data-part="grid">${gridSvg(p, r)}</div><div class="wr-say"><p>${lead} ${esc(p.why)}</p><p data-part="answers" aria-live="polite">${answersHtml(p, r)}</p><p class="wr-cell">Number in a cell: ${esc(p.cell)}</p>${field}</div></div>`;
}

function row(p: Problem, i: number): string {
  const choice = (value: string) =>
    `<input type="radio" name="wr-${p.id}" id="wr-${p.id}-${value}" value="${value}" class="wr-${value}" autocomplete="off"><label for="wr-${p.id}-${value}">${value}</label>`;
  const first = i === 0;
  return `<li data-id="${p.id}" class="${p.works ? "wr-works" : "wr-fails"}${first ? " wr-open" : ""}" role="group" aria-labelledby="wr-${p.id}"><p id="wr-${p.id}">${esc(p.ask)}</p>${first ? '<span class="wr-given">works</span>' : choice("works") + choice("fails")}${panel(p)}</li>`;
}

export function render(): string {
  const list = (longest: boolean) => `<ol>${PROBLEMS.map((p, i) => (p.longest === longest ? row(p, i) : "")).join("")}</ol>`;
  return `<p class="wr-key"><span>Row: where a window starts. Column: where it ends.</span> <span><i class="wr-k-good"></i>passes the test</span> <span><i class="wr-k-path"></i>looked at by the loop</span></p>
<p class="wr-group">The longest stretch <span>(first loop)</span></p>${list(true)}
<p class="wr-group">The shortest stretch <span>(second loop)</span></p>${list(false)}`;
}

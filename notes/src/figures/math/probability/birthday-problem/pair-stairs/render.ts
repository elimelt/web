// Markup for the stairs of pairs, the chance of a match below them on the same
// axis, and one dot per batch where its first match came.

import { count } from "#lib/format.ts";
import { BATCHES, DIGITS, SIZE, chance, firsts, matches, names, pairs, type State } from "./model.ts";

export const START: State = { n: 20, digits: 2, batch: 0 };

const pct = (x: number): number => (x / SIZE) * 100;

/** The outline of the columns 1 to n, each as high as the commits before it. */
export function stairs(n: number): string {
  let d = "M0 0";
  for (let j = 1; j <= n; j++) d += `V${j - 1}H${j}`;
  return `${d}V0Z`;
}

const curve = (digits: number): string => Array.from({ length: SIZE }, (_, k) => `${k ? "L" : "M"}${k + 0.5} ${(chance(k + 1, digits) * 100).toFixed(2)}`).join("");

/** Dots stand on one another where batches agree. */
function dots(digits: number, batch: number): string {
  const height = new Map<number, number>();
  return firsts(digits)
    .map((j, b) => {
      if (!j) return "";
      const h = height.get(j) ?? 0;
      height.set(j, h + 1);
      return `<i${b === batch ? ' class="ps-now"' : ""} style="left:${pct(j - 0.5).toFixed(2)}%;bottom:${(h * 0.45).toFixed(2)}rem"></i>`;
    })
    .join("");
}

export function percent(p: number): string {
  if (p === 1) return "100%";
  if (p > 0.9995) return "over 99.9%";
  if (p > 0.995) return `${(p * 100).toFixed(1)}%`;
  return p < 0.0995 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`;
}

const average = (mu: number): string => (mu >= 100 ? count(Math.round(mu)) : mu >= 9.95 ? mu.toFixed(1) : mu.toFixed(2));
const several = (n: number, one: string, many: string): string => `${count(n)} ${n === 1 ? one : many}`;

export interface View {
  taken: string;
  here: string;
  later: string;
  commits: string;
  pairs: string;
  average: string;
  found: string;
  curve: string;
  at: number;
  height: number;
  chance: string;
  dots: string;
  none: string;
  first: string;
}

export function view(s: State): View {
  const all = matches(s);
  const cell = ([i, j]: [number, number]) => `M${j - 1} ${i - 1}h1v1h-1z`;
  const mu = pairs(s.n) / names(s.digits);
  const p = chance(s.n, s.digits);
  const first = all[0];
  const without = firsts(s.digits).filter((j) => !j).length;
  const name = first && BATCHES[s.batch][first[1] - 1].slice(0, s.digits);
  return {
    taken: stairs(s.n),
    here: all.filter(([, j]) => j <= s.n).map(cell).join(""),
    later: all.filter(([, j]) => j > s.n).map(cell).join(""),
    commits: several(s.n, "commit", "commits"),
    pairs: several(pairs(s.n), "pair", "pairs"),
    average: average(mu),
    found: count(all.filter(([, j]) => j <= s.n).length),
    curve: curve(s.digits),
    at: pct(s.n - 0.5),
    height: p * 100,
    chance: percent(p),
    dots: dots(s.digits, s.batch),
    none: without ? `${without} batches have no equal pair.` : "",
    first: first ? `In this batch the first equal pair is commits ${first[0]} and ${first[1]}, which both begin with <code>${name}</code>.` : `In this batch all ${SIZE} names differ.`,
  };
}

export function render(): string {
  const v = view(START);
  const radios = DIGITS.map((d) => `<label><input type="radio" name="digits" value="${d}"${d === START.digits ? " checked" : ""} disabled><span>${d}</span></label>`).join("");
  const ticks = [1, 20, 40, 60].map((x) => `<span style="left:${pct(x - 0.5)}%">${x}</span>`).join("") + `<span class="ps-end">${SIZE} commits</span>`;
  return `<div class="ps-controls"><label class="ps-n">Commits <input type="range" name="n" min="1" max="${SIZE}" value="${START.n}" aria-valuetext="${v.commits}, ${v.pairs}" disabled></label>
<fieldset><legend>Digits kept</legend><span aria-hidden="true">Digits kept</span>${radios}</fieldset>
<button type="button" name="next" disabled>Next ${SIZE} commits</button></div>
<div class="ps-plot ps-top"><svg viewBox="0 0 ${SIZE} ${SIZE}" preserveAspectRatio="none" aria-hidden="true"><path class="ps-all" d="${stairs(SIZE)}"/><path class="ps-taken" data-part="taken" d="${v.taken}"/><path class="ps-later" data-part="later" d="${v.later}"/><path class="ps-here" data-part="here" d="${v.here}"/></svg>
<dl class="ps-count"><div><dt data-part="commits">${v.commits}</dt><dd>make <b data-part="pairs">${v.pairs}</b></dd></div>
<div><dt>equal pairs</dt><dd><b data-part="average">${v.average}</b> on average, <b class="ps-found"><i></i><span data-part="found">${v.found}</span></b> here</dd></div></dl></div>
<p class="ps-chance">Chance of at least one equal pair: <output name="chance">${v.chance}</output></p>
<div class="ps-plot ps-low" role="img" aria-label="Chance that at least two of the commits so far share a name"><svg viewBox="0 0 ${SIZE} 100" preserveAspectRatio="none" aria-hidden="true"><path class="ps-half" d="M0 50H${SIZE}"/><path class="ps-curve" data-part="curve" d="${v.curve}"/></svg>
<i class="ps-at" data-part="at" style="left:${v.at}%;bottom:${v.height}%"></i><span class="ps-half-name">50%</span></div>
<div class="ps-ticks" aria-hidden="true">${ticks}</div>
<p class="ps-under">Position of the first equal pair in ${BATCHES.length} batches of ${SIZE} commits, one dot per batch. The outlined batch is drawn above. <span data-part="none">${v.none}</span></p>
<div class="ps-dots" data-part="dots" role="img" aria-label="Position of the first equal pair in each batch">${v.dots}</div>
<p class="ps-first" data-part="first" aria-live="polite">${v.first}</p>`;
}

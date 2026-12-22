// Markup for the pivot-choice figure. The forward phase of row reduction is
// drawn as one matrix per pivot that has a choice: its candidate entries are
// buttons, and choosing one runs the swap and the eliminations it implies.
// After the last choice come the row echelon form, the reduced form and the
// computed solution beside the exact one. The build renders the run in which
// every pivot is the first nonzero entry of its column, with the buttons
// disabled; the client redraws the same parts from these functions.

import { esc } from "../../shared/format";
import {
  ARITH_LABEL,
  DIGITS,
  PRESETS,
  fmt,
  fmtDec,
  growth,
  opLabel,
  parseRows,
  reduce,
  sub1,
  varName,
  type Arith,
  type Choice,
  type Q,
  type Run,
  type Solution,
} from "./model";

export interface Props {
  preset?: unknown;
  arith?: unknown;
}

const PARAMS = ["t", "u", "v", "w", "z"];

export const presetOf = (v: unknown): string => (typeof v === "string" && v in PRESETS ? v : "small-pivot");
export const arithOf = (v: unknown, key: string): Arith => (v === "exact" || v === "sig3" ? v : PRESETS[key].arith);

/** One matrix entry: an integer or a stacked fraction in exact mode, a decimal otherwise. */
function value(a: Q, arith: Arith): string {
  const full = fmt(a, arith);
  if (arith !== "exact" || a.d === 1n) return `<span class="rr-v">${esc(full)}</span>`;
  const sgn = a.n < 0n ? `<span class="rr-sgn">−</span>` : "";
  const n = a.n < 0n ? -a.n : a.n;
  return `<span class="rr-v rr-q" aria-label="${esc(full)}">${sgn}<span class="rr-fr"><span>${n}</span><span>${a.d}</span></span></span>`;
}

/**
 * A matrix. With `choice`, its candidate entries in the pivot column are
 * buttons (k is the pivot's index), the chosen one pressed and the largest
 * marked. `pivots` outlines entries that already hold pivots.
 */
export function matrix(M: Q[][], arith: Arith, pivots: [number, number][], choice?: { k: number; ch: Choice }, live = false): string {
  const N = M[0].length;
  const piv = new Set(pivots.map(([r, c]) => `${r},${c}`));
  const head =
    `<thead><tr><th scope="col"><span class="rr-sr">row</span></th>` +
    Array.from({ length: N }, (_, j) => `<th scope="col"${j === N - 1 ? ` class="rr-aug"` : ""}>${j === N - 1 ? "b" : varName(j)}</th>`).join("") +
    `</tr></thead>`;
  const rows = M.map((row, i) => {
    const cells = row
      .map((a, j) => {
        const cls = [j === N - 1 ? "rr-aug" : "", piv.has(`${i},${j}`) ? "rr-piv" : ""];
        let body = value(a, arith);
        if (choice && j === choice.ch.c && choice.ch.cand.includes(i)) {
          const { k, ch } = choice;
          const chosen = ch.chosen === i;
          if (i === ch.largest) cls.push("rr-max");
          const label = `Pivot ${k + 1}: take ${fmt(a, arith)} in row ${i + 1}${i === ch.largest ? ", the largest in magnitude" : ""}`;
          body = `<button type="button" class="rr-cand" data-k="${k}" data-i="${i}" aria-pressed="${chosen}" aria-label="${esc(label)}"${live ? "" : " disabled"}>${body}</button>`;
        }
        const c = cls.filter(Boolean).join(" ");
        return `<td${c ? ` class="${c}"` : ""}>${body}</td>`;
      })
      .join("");
    return `<tr><th scope="row">R${sub1(i)}</th>${cells}</tr>`;
  });
  return `<table class="rr-mat">${head}<tbody>${rows.join("")}</tbody></table>`;
}

const vec = (x: Q[], arith: Arith): string => `(${x.map((v) => fmt(v, arith)).join(", ")})`;

function describe(sol: Solution, arith: Arith): string {
  if (sol.kind === "none") return `no solution (row ${sol.row + 1} reads 0 = 1)`;
  if (sol.kind === "unique") return `x = ${vec(sol.x, arith)}`;
  const terms = sol.dirs.map((d, i) => ` + ${PARAMS[i]}${vec(d, arith)}`).join("");
  const frees = sol.free.map((f, i) => `${varName(f)} = ${PARAMS[i]}`).join(" and ");
  return `x = ${vec(sol.particular, arith)}${terms}, with ${frees} free`;
}

function approx(sol: Solution): string {
  if (sol.kind === "none") return "no solution";
  if (sol.kind === "infinite") return "infinitely many solutions";
  return `x = (${sol.x.map((v) => fmtDec(v, DIGITS + 1)).join(", ")})`;
}

/** Shown when a choice has a real alternative, or needs a swap. */
const shown = (ch: Choice): boolean => ch.cand.length > 1 || ch.cand[0] !== ch.r;

const rho = (g: number): string => (g >= 100 ? String(Math.round(g)) : String(Number(g.toPrecision(3))));

export interface View {
  key: string;
  arith: Arith;
  picks: number[];
  run: Run;
  exact: Run;
}

/** The run for `picks`, and the exact run with partial pivoting for comparison. */
export function makeView(key: string, arith: Arith, picks: number[]): View {
  const A = parseRows(PRESETS[key].rows);
  return { key, arith, picks, run: reduce(A, "first", arith, picks), exact: reduce(A, "partial", "exact") };
}

/** The picks the first-nonzero rule makes: what the build shows. */
export function firstPicks(key: string, arith: Arith): number[] {
  return reduce(parseRows(PRESETS[key].rows), "first", arith).choices.map((ch) => ch.chosen!);
}

export function stages(v: View, live = false): string {
  const { run, arith } = v;
  const out: string[] = [];
  let n = 0;
  run.choices.forEach((ch, k) => {
    if (!shown(ch)) return;
    n++;
    const done = run.choices.slice(0, k).map((c) => [c.r, c.c] as [number, number]);
    const ops = ch.chosen === null ? [] : run.steps.slice(ch.from, ch.to + 1).map((s) => opLabel(s.op, arith));
    const foot =
      ch.chosen === null
        ? `<p class="rr-ops rr-wait">Choose a pivot in column ${varName(ch.c)}.</p>`
        : `<p class="rr-ops">${ops.length ? ops.map((o) => `<span>${esc(o)}</span>`).join("") : "no operation"}</p>`;
    out.push(
      `<section class="rr-stage"><p class="rr-sh">${n}. Pivot for ${varName(ch.c)} <span>(${ch.cand.length} candidates)</span></p>${matrix(ch.M, arith, done, { k, ch }, live)}${foot}</section>`,
    );
  });
  if (run.complete) {
    const ech = run.steps.find((s) => s.echelon)!;
    const g = growth(run);
    out.push(
      `<section class="rr-stage"><p class="rr-sh">${++n}. Row echelon form</p>${matrix(ech.M, arith, ech.pivots)}<p class="rr-ops">growth factor ρ = ${rho(g)}</p></section>`,
    );
    const last = run.steps[run.steps.length - 1];
    const back = run.steps.filter((s) => s.phase === "backward").length;
    out.push(
      `<section class="rr-stage"><p class="rr-sh">${++n}. Reduced row echelon form</p>${matrix(last.M, arith, last.pivots)}<p class="rr-ops">after ${back} backward step${back === 1 ? "" : "s"}</p></section>`,
    );
  }
  return out.join("");
}

/** The computed solution, against the exact one. */
export function result(v: View): string {
  const { run, arith, exact } = v;
  if (!run.complete || !run.solution) {
    const k = run.choices.findIndex((c) => c.chosen === null);
    return `Choose the pivot for ${varName(run.choices[k].c)} to continue the forward phase.`;
  }
  if (arith === "exact") return `In exact arithmetic: ${describe(run.solution, arith)}. Every choice of nonzero pivots gives this solution.`;
  return `With every entry rounded to ${DIGITS} significant digits: ${describe(run.solution, arith)}. Exact solution: ${approx(exact.solution!)}.`;
}

export function resultTone(v: View): string {
  const { run, exact } = v;
  if (!run.complete || !run.solution) return "";
  if (v.arith === "exact") return "good";
  const a = run.solution;
  const b = exact.solution!;
  if (a.kind !== b.kind) return "bad";
  if (a.kind === "unique" && b.kind === "unique") {
    const num = (q: Q) => Number(q.n) / Number(q.d);
    const err = Math.max(...a.x.map((x, i) => Math.abs(num(x) - num(b.x[i]))));
    const size = Math.max(...b.x.map((x) => Math.abs(num(x))));
    if (err > 0.05 * Math.max(size, 1e-300)) return "bad";
  }
  return "good";
}

const ARITH_BUTTONS: Arith[] = ["sig3", "exact"];

export function render(props: Props): string {
  const key = presetOf(props.preset);
  const arith = arithOf(props.arith, key);
  const v = makeView(key, arith, firstPicks(key, arith));
  const buttons = ARITH_BUTTONS.map(
    (a) => `<button type="button" name="arith" value="${a}" aria-pressed="${a === arith}" disabled>${esc(ARITH_LABEL[a])}</button>`,
  ).join("");
  return [
    `<figure class="rr" data-preset="${key}" data-arith="${arith}">`,
    `<div class="rr-stages" data-part="stages">${stages(v)}</div>`,
    `<div class="rr-foot"><p class="rr-result" data-part="result" data-tone="${resultTone(v)}" aria-live="polite">${esc(result(v))}</p>`,
    `<div class="rr-arith" role="group" aria-label="Arithmetic">${buttons}</div></div>`,
    `<div class="rr-legend"><span><i class="rr-k-cand"></i>candidate pivot</span><span><i class="rr-k-max"></i>largest in magnitude (partial pivoting)</span><span><i class="rr-k-piv"></i>pivot</span></div>`,
    `<figcaption>Computed in the page. Each candidate pivot is a nonzero entry at or below the current row of its column; choosing one swaps it into place and subtracts multiples of its row from the rows below, and later columns are then reduced from that matrix. A column with a single candidate is reduced without a choice. The backward phase scales each pivot to 1 and clears the entries above it. With ${DIGITS} significant digits, every input and every intermediate result is rounded to three decimal digits, half to even, a simulation of floating point with a short significand. ρ is the largest coefficient entry up to row echelon form over the largest entry of A.</figcaption>`,
    `</figure>`,
  ].join("");
}

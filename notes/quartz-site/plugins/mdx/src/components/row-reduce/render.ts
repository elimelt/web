// Markup for the row-reduction stepper. The build renders step 0 of the
// preset with its controls disabled; the client redraws the same parts from
// these functions after every step or edit.

import { esc } from "../../shared/format";
import {
  ARITHS,
  ARITH_LABEL,
  DIGITS,
  PRESETS,
  PRESET_KEYS,
  RULES,
  RULE_LABEL,
  entryText,
  fmt,
  fmtDec,
  opLabel,
  parseRows,
  reduce,
  startPreset,
  sub1,
  varName,
  type Arith,
  type Q,
  type Run,
  type Rule,
  type Solution,
} from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

const PARAMS = ["t", "u", "v", "w", "z"];

/** One matrix entry: an integer or a stacked fraction in exact mode, a decimal otherwise. */
function cell(a: Q, arith: Arith): string {
  const full = fmt(a, arith);
  if (arith !== "exact" || a.d === 1n) return `<span class="rr-v" title="${esc(full)}">${esc(full)}</span>`;
  const sgn = a.n < 0n ? `<span class="rr-sgn">−</span>` : "";
  const n = a.n < 0n ? -a.n : a.n;
  return `<span class="rr-v rr-q" title="${esc(full)}">${sgn}<span class="rr-fr"><span>${n}</span><span>${a.d}</span></span></span>`;
}

/**
 * The augmented matrix at step k. At step 0 the entries are text inputs
 * holding `texts`; later steps show the computed values.
 */
export function matrix(run: Run, k: number, texts: string[][], invalid: boolean[][] = [], live = false): string {
  const s = run.steps[k];
  const m = s.M.length;
  const N = s.M[0].length;
  const piv = new Set(s.pivots.map(([r, c]) => `${r},${c}`));
  const op = s.op;
  const changed = new Set<number>();
  let source = -1;
  if (op?.kind === "swap") {
    changed.add(op.i);
    changed.add(op.j);
  } else if (op?.kind === "add") {
    changed.add(op.target);
    source = op.source;
  } else if (op?.kind === "scale") changed.add(op.row);
  const head =
    `<thead><tr><th scope="col"><span class="rr-sr">row</span></th>` +
    Array.from({ length: N }, (_, j) => `<th scope="col"${j === N - 1 ? ` class="rr-aug"` : ""}>${j === N - 1 ? "b" : varName(j)}</th>`).join("") +
    `</tr></thead>`;
  const rows = s.M.map((row, i) => {
    const cls = changed.has(i) ? "rr-chg" : i === source ? "rr-src" : "";
    const cells = row
      .map((a, j) => {
        const c = [j === N - 1 ? "rr-aug" : "", piv.has(`${i},${j}`) ? "rr-piv" : "", s.at && s.at[0] === i && s.at[1] === j ? "rr-at" : ""]
          .filter(Boolean)
          .join(" ");
        const body =
          k === 0
            ? `<input type="text" inputmode="text" autocomplete="off" spellcheck="false" data-i="${i}" data-j="${j}" value="${esc(entryText(texts[i][j]))}" aria-label="row ${i + 1}, ${j === N - 1 ? "right-hand side" : `coefficient of x${j + 1}`}"${invalid[i]?.[j] ? ` aria-invalid="true"` : ""}${live ? "" : " disabled"}>`
            : cell(a, run.arith);
        return `<td${c ? ` class="${c}"` : ""}>${body}</td>`;
      })
      .join("");
    return `<tr${cls ? ` class="${cls}"` : ""}><th scope="row">R${sub1(i)}</th>${cells}</tr>`;
  });
  const label = `Augmented matrix after step ${k} of ${run.steps.length - 1}, ${m} rows`;
  return `<table class="rr-mat" aria-label="${esc(label)}">${head}<tbody>${rows.join("")}</tbody></table>`;
}

export function stepLabel(run: Run, k: number): string {
  const s = run.steps[k];
  const phase = s.phase === "start" ? "input" : s.phase === "forward" ? "forward phase" : "backward phase";
  return `Step ${k} of ${run.steps.length - 1} · ${phase}`;
}

const vec = (x: Q[], arith: Arith): string => `(${x.map((v) => fmt(v, arith)).join(", ")})`;

function describe(sol: Solution, arith: Arith): string {
  if (sol.kind === "none") return `row ${sol.row + 1} reads 0 = 1`;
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

/** The result line: the solution set at the last step, otherwise where the reduction stands. */
export function result(run: Run, k: number, exact: Run | null): string {
  const last = run.steps.length - 1;
  const s = run.steps[k];
  if (k < last) {
    if (s.echelon) return `Row echelon form: back substitution could start here. The backward phase reaches reduced row echelon form at step ${last}.`;
    return `The solution set is read off at step ${last}, when the matrix is in reduced row echelon form.`;
  }
  const sol = run.solution;
  const head = sol.kind === "none" ? "No solution" : sol.kind === "unique" ? "Unique solution" : "Infinitely many solutions";
  const body = `${head}: ${describe(sol, run.arith)}.`;
  if (run.arith === "exact" || !exact) return body;
  return `${head} in ${DIGITS}-digit arithmetic: ${describe(sol, run.arith)}. Exact arithmetic: ${approx(exact.solution)}.`;
}

/** The result line while an input cell does not parse; stepping is disabled until it does. */
export function invalidMessage(i: number, j: number, N: number): string {
  const col = j === N - 1 ? "b" : varName(j);
  return `Row ${i + 1}, column ${col} is not a valid entry. Use at most 3 digits before and after the point, or a fraction such as 1/3 with terms up to 999.`;
}

export function resultTone(run: Run, k: number, exact: Run | null): string {
  if (k < run.steps.length - 1) return "";
  if (run.solution.kind === "none") return "bad";
  if (exact && run.arith !== "exact") {
    const a = run.solution;
    const b = exact.solution;
    if (a.kind !== b.kind) return "bad";
    if (a.kind === "unique" && b.kind === "unique") {
      const err = Math.max(...a.x.map((v, i) => Math.abs(Number(v.n) / Number(v.d) - Number(b.x[i].n) / Number(b.x[i].d))));
      const size = Math.max(...b.x.map((v) => Math.abs(Number(v.n) / Number(v.d))));
      if (err > 0.05 * Math.max(size, 1e-300)) return "bad";
    }
  }
  return "good";
}

export interface View {
  texts: string[][];
  rule: Rule;
  arith: Arith;
  run: Run;
  exact: Run | null;
  k: number;
}

export function makeView(texts: string[][], rule: Rule, arith: Arith, k = 0): View {
  const A = parseRows(texts);
  const run = reduce(A, rule, arith);
  const exact = arith === "exact" ? null : reduce(A, rule, "exact");
  return { texts, rule, arith, run, exact, k: Math.min(k, run.steps.length - 1) };
}

export function initialView(key: string): View {
  const p = PRESETS[key];
  return makeView(p.rows.map((r) => r.slice()), p.rule, p.arith);
}

const CAPTION =
  "Each step applies one elementary row operation, computed in the browser. The forward phase chooses a pivot in each column, swaps it into place and clears the entries below it; the backward phase scales each pivot to 1 and clears the entries above it. " +
  `With 3 significant digits, every input and every intermediate result is rounded to three decimal digits, a simulation of floating point with a short significand. Edit the entries at step 0: integers, decimals such as 0.25, or fractions such as 1/3, with at most 3 digits in each part.`;

const SHORT_CAPTION =
  "The stepper above, loaded with a system whose first pivot, 0.001, is small next to the other entries of its column. Change the pivot choice or the arithmetic to compare the computed solutions.";

const select = (name: string, label: string, opts: [string, string][], value: string): string =>
  `<label class="rr-sel"><span>${esc(label)}</span><select name="${name}" disabled>${opts
    .map(([v, t]) => `<option value="${v}"${v === value ? " selected" : ""}>${esc(t)}</option>`)
    .join("")}</select></label>`;

export function render(props: Props): string {
  const key = startPreset(props.preset);
  const v = initialView(key);
  const tone = resultTone(v.run, 0, v.exact);
  return [
    `<figure class="rr" data-preset="${key}">`,
    `<form class="rr-controls">`,
    select("preset", "Example", [...PRESET_KEYS.map((k) => [k, PRESETS[k].label] as [string, string]), ["custom", "Edited"]], key),
    select("rule", "Pivot choice", RULES.map((r) => [r, RULE_LABEL[r]]), v.rule),
    select("arith", "Arithmetic", ARITHS.map((a) => [a, ARITH_LABEL[a]]), v.arith),
    `</form>`,
    `<div class="rr-bar"><button type="button" name="next" class="rr-primary" disabled>Next step</button><button type="button" name="back" disabled>Back</button><button type="button" name="end" disabled>To end</button><button type="button" name="reset" disabled>Reset</button></div>`,
    `<div class="rr-opbox"><p class="rr-step" data-part="step">${esc(stepLabel(v.run, 0))}</p>`,
    `<p class="rr-op" data-part="op">${esc(opLabel(null, v.arith))}</p>`,
    `<p class="rr-note" data-part="note" aria-live="polite">${esc(v.run.steps[0].note)}</p></div>`,
    `<div class="rr-matwrap" data-part="matrix">${matrix(v.run, 0, v.texts)}</div>`,
    `<p class="rr-result" data-part="result" data-tone="${tone}">${esc(result(v.run, 0, v.exact))}</p>`,
    `<div class="rr-legend"><span><i class="rr-k-piv"></i>pivot</span><span><i class="rr-k-chg"></i>row changed by the step</span><span><i class="rr-k-src"></i>row it uses</span></div>`,
    `<figcaption>${esc(props.caption === "short" ? SHORT_CAPTION : CAPTION)}</figcaption>`,
    `</figure>`,
  ].join("");
}


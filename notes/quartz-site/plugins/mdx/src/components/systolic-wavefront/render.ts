// Markup for the systolic-array figure: A and B with the entries entering
// this cycle marked, the grid of cells with what each one does this cycle,
// and a line on how much of the array is busy.

import { esc } from "../../shared/format";
import { busy, feedA, feedB, matrices, product, simulate, totalCycles, type Cell, type Matrix, type Shape } from "./model";

export const M_CHOICES = [2, 3, 4];
export const N_CHOICES = [2, 3, 4];
export const K_CHOICES = [2, 3, 4, 6, 8];
export const DEFAULT: Shape = { M: 3, N: 3, K: 4 };

export interface View {
  s: Shape;
  A: Matrix;
  B: Matrix;
  states: Cell[][][];
  t: number;
}

export function makeView(s: Shape, t = 0): View {
  const { A, B } = matrices(s);
  return { s, A, B, states: simulate(A, B), t };
}

function matrixTable(name: string, X: Matrix, hot: (r: number, c: number) => boolean, cls: string): string {
  const cells = X.map((row, r) => row.map((v, c) => `<span${hot(r, c) ? ` class="${cls}"` : ""}>${v}</span>`).join("")).join("");
  return `<div class="sw-mat"><span class="sw-mat-name">${name}</span><div class="sw-mat-grid" style="grid-template-columns: repeat(${X[0].length}, auto)" role="img" aria-label="Matrix ${name}">${cells}</div></div>`;
}

const sub = (x: string) => `<sub>${x}</sub>`;

export function body(v: View): string {
  const { s, A, B, t } = v;
  const T = totalCycles(s);
  const state = v.states[t];
  const done = t === T;
  const enteringA = (i: number, k: number) => !done && feedA(A, i, t)?.k === k;
  const enteringB = (k: number, j: number) => !done && feedB(B, j, t)?.k === k;
  const mats = `<div class="sw-mats">${matrixTable("A", A, enteringA, "sw-in-a")}${matrixTable("B", B, enteringB, "sw-in-b")}</div>`;

  const cells: string[] = [`<div class="sw-corner">t = ${t}</div>`];
  for (let j = 0; j < s.N; j++) {
    const f = done ? null : feedB(B, j, t);
    cells.push(`<div class="sw-feed sw-feed-b">${f ? `b${sub(`${f.k}${j}`)}=${f.v}` : "·"}</div>`);
  }
  for (let i = 0; i < s.M; i++) {
    const f = done ? null : feedA(A, i, t);
    cells.push(`<div class="sw-feed sw-feed-a">${f ? `a${sub(`${i}${f.k}`)}=${f.v}` : "·"}</div>`);
    for (let j = 0; j < s.N; j++) {
      const c = state[i][j];
      const on = c.a && c.b;
      const op = on ? `+${c.a!.v}×${c.b!.v}` : "";
      cells.push(`<div class="sw-cell${on ? " sw-on" : ""}${done ? " sw-done" : ""}"><span class="sw-acc">${c.acc}</span><span class="sw-op">${op || "&nbsp;"}</span></div>`);
    }
  }
  const grid = `<div class="sw-grid" style="grid-template-columns: auto repeat(${s.N}, minmax(0, 1fr))">${cells.join("")}</div>`;
  return mats + grid + `<p class="sw-status" aria-live="polite">${esc(status(v))}</p>`;
}

export function status(v: View): string {
  const { s, t } = v;
  const T = totalCycles(s);
  if (t === T) {
    const ok = v.states[T].every((row, i) => row.every((c, j) => c.acc === product(v.A, v.B)[i][j]));
    const util = (100 * s.K) / T;
    return `Done after ${T} = M + N + K − 2 cycles. ${ok ? "Each cell holds its element of AB (checked against a direct multiply)." : "The result does not match AB."} The ${s.M * s.N} cells were busy for ${s.M * s.N * s.K} of ${s.M * s.N * T} cell-cycles, K / (M + N + K − 2) = ${util.toFixed(0)}%.`;
  }
  const n = busy(v.states[t]);
  return `Cycle ${t} (cycles run 0 to ${T - 1}): ${n} of ${s.M * s.N} cells multiply, those with i + j ≤ ${t} ≤ i + j + ${s.K - 1}, because A[i][k] and B[k][j] reach cell (i, j) together in cycle i + j + k.`;
}

function options(choices: number[], value: number): string {
  return choices.map((c) => `<option value="${c}"${c === value ? " selected" : ""}>${c}</option>`).join("");
}

export function controls(s: Shape, t: number): string {
  const T = totalCycles(s);
  return [
    `<div class="sw-controls">`,
    `<label class="sw-field"><span>M rows</span><select name="m" disabled>${options(M_CHOICES, s.M)}</select></label>`,
    `<label class="sw-field"><span>N columns</span><select name="n" disabled>${options(N_CHOICES, s.N)}</select></label>`,
    `<label class="sw-field"><span>K</span><select name="k" disabled>${options(K_CHOICES, s.K)}</select></label>`,
    `<label class="sw-slider"><span>Cycle <output name="t-out">${t}</output></span><input type="range" name="t" min="0" max="${T}" step="1" value="${t}" disabled></label>`,
    `<div class="sw-buttons"><button type="button" name="back" disabled>Back</button><button type="button" name="step" disabled>Step</button><button type="button" name="play" disabled>Play</button></div>`,
    `</div>`,
  ].join("");
}

export function render(): string {
  const v = makeView(DEFAULT);
  return [
    `<figure class="sw">`,
    `<div data-part="controls">${controls(v.s, v.t)}</div>`,
    `<div data-part="body">${body(v)}</div>`,
    `<figcaption>Simulation of an M × N output-stationary systolic array computing C = AB for a K-long inner dimension, one clock cycle per step. Orange entries of A and purple entries of B enter the array this cycle; row i of A is delayed by i cycles and column j of B by j cycles. Each cell shows its accumulator and, when both operands are present, the product it adds at the end of the cycle. The busy cells form the diagonal wavefront.</figcaption>`,
    `</figure>`,
  ].join("");
}

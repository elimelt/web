// Markup for the backpropagation-through-time figure, a static figure computed
// at build time. The "vanilla" preset draws the gradient norm against the
// distance k for several values of rho on one log axis, each with its bound
// rho^k dashed in the same color, and a table of the values the note quotes.
// The "gated" preset fixes k = 50 and sweeps the carry-gate bias b instead,
// for the three cells at two values of rho.

import { esc, num } from "../../shared/format";
import { CELLS, DRIVE, FLOOR, N, T, presetById, relative, run, weights, type Cell, type Params, type Result } from "./model";

const W = 640;
const H = 260;
const M = { left: 68, right: 22, top: 12, bottom: 48 };
/** The distance the tables and the gated chart read. */
export const K_READ = 50;

export const NAMES: Record<Cell, string> = { vanilla: "vanilla RNN", lstm: "LSTM", gru: "GRU" };
/** Series colors, smallest rho first. */
export const COLORS = ["blue", "green", "purple", "orange", "red"];
export const CELL_COLOR: Record<Cell, string> = { vanilla: "gray", lstm: "blue", gru: "orange" };

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
export const pow10 = (e: number): string => (e === 0 ? "1" : `10${String(e).replace(/./g, (c) => SUP[c] ?? c)}`);

/** 3.2 × 10⁻⁷, or a plain number between 0.01 and 100. */
export function sci(v: number): string {
  if (v >= 0.01 && v < 100) return num(v, v < 1 ? 3 : 1);
  const e = Math.floor(Math.log10(v));
  const m = v / 10 ** e;
  return `${num(m, 1)} × ${pow10(e)}`;
}

/** Below the drawn floor the value is reported as an upper bound. */
const value = (v: number): string => (v <= FLOOR ? `&lt; ${pow10(Math.log10(FLOOR))}` : sci(v));

export const params = (rho: number, bias: number): Params => ({ rho, bias, drive: DRIVE });

/** The log-scale frame shared by both charts: grid, y ticks and x ticks. */
function frame(x: (v: number) => number, y: (v: number) => number, top: number, bottom: number, xTicks: number[], xLabel: string): string[] {
  const parts: string[] = [];
  for (let e = top; e >= bottom; e -= 4) {
    parts.push(
      `<line class="bg-grid${e === 0 ? " bg-one" : ""}" x1="${M.left}" x2="${W - M.right}" y1="${y(10 ** e)}" y2="${y(10 ** e)}"/>`,
      `<text class="bg-tick" x="${M.left - 6}" y="${y(10 ** e) + 4}" text-anchor="end">${pow10(e)}</text>`,
    );
  }
  for (const t of xTicks) parts.push(`<text class="bg-tick" x="${x(t)}" y="${H - M.bottom + 19}" text-anchor="middle">${t}</text>`);
  parts.push(`<text class="bg-tick bg-axis" x="${W - M.right}" y="${H - 6}" text-anchor="end">${xLabel}</text>`);
  return parts;
}

const logScale = (top: number, bottom: number) => (v: number) => {
  const l = Math.min(top, Math.max(bottom, Math.log10(Math.max(v, 10 ** bottom))));
  return M.top + ((top - l) / (top - bottom)) * (H - M.top - M.bottom);
};

// --- vanilla: norm against k, one line per rho -------------------------------

export const RHOS = [0.9, 1.3, 1.65, 1.7, 2];

export function vanillaChart(results: Result[], rhos: number[]): string {
  const top = 8;
  const bottom = Math.log10(FLOOR);
  const x = (k: number) => M.left + (k / T) * (W - M.left - M.right);
  const y = logScale(top, bottom);
  const parts = frame(x, y, top, bottom, [0, 20, 40, 60, 80, 100], "steps back from the loss, k →");
  const path = (vals: number[]) => vals.map((v, k) => `${k ? "L" : "M"}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  rhos.forEach((rho, i) => {
    const bound = Array.from({ length: T + 1 }, (_, k) => rho ** k);
    parts.push(`<path class="bg-line bg-bound bg-${COLORS[i]}" d="${path(bound)}"/>`);
  });
  results.forEach((r, i) => parts.push(`<path class="bg-line bg-${COLORS[i]}" d="${path(r.norms.map((_, k) => relative(r, k)))}"/>`));
  const label = `Gradient norm of a tanh RNN against distance k on a log scale, for ρ = ${rhos.map((r) => num(r, 2)).join(", ")}. ${results
    .map((r, i) => `At ρ = ${num(rhos[i], 2)} the gradient ${T} steps back is ${value(relative(r, T)).replace("&lt;", "below")} of its value at the loss`)
    .join("; ")}.`;
  return `<svg class="bg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export function vanillaTable(results: Result[], rhos: number[]): string {
  const rows = results
    .map(
      (r, i) =>
        `<tr><th scope="row"><i class="bg-sw bg-sw-${COLORS[i]}"></i>${num(rhos[i], 2)}</th><td>${value(relative(r, K_READ))}</td><td>${sci(rhos[i] ** K_READ)}</td><td>${value(relative(r, T))}</td><td>${num(r.meanCarry, 2)}</td></tr>`,
    )
    .join("");
  return `<table class="bg-table"><thead><tr><th scope="col">ρ</th><th scope="col">k = ${K_READ}</th><th scope="col">bound ρ<sup>${K_READ}</sup></th><th scope="col">k = ${T}</th><th scope="col">mean tanh′</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// --- gated: the norm at k = 50 against the carry-gate bias --------------------

export const BIASES = Array.from({ length: 17 }, (_, i) => i / 4);
export const GATED_RHOS = [0.9, 2];

export interface Sweep {
  cell: Cell;
  rho: number;
  /** relative(run, K_READ) at each bias in BIASES. */
  values: number[];
}

export function sweeps(): Sweep[] {
  const out: Sweep[] = [];
  for (const rho of GATED_RHOS) {
    for (const cell of CELLS) {
      const wt = weights(cell);
      out.push({ cell, rho, values: BIASES.map((b) => relative(run(cell, params(rho, b), wt), K_READ)) });
    }
  }
  return out;
}

export function gatedChart(all: Sweep[]): string {
  const top = 4;
  const bottom = -12;
  const b0 = BIASES[0];
  const b1 = BIASES[BIASES.length - 1];
  const x = (b: number) => M.left + ((b - b0) / (b1 - b0)) * (W - M.left - M.right);
  const y = logScale(top, bottom);
  const parts = frame(x, y, top, bottom, [0, 1, 2, 3, 4], "carry-gate bias b →");
  for (const s of all) {
    const d = s.values.map((v, i) => `${i ? "L" : "M"}${x(BIASES[i]).toFixed(1)} ${y(v).toFixed(1)}`).join("");
    parts.push(`<path class="bg-line bg-${CELL_COLOR[s.cell]}${s.rho === GATED_RHOS[0] ? "" : " bg-dashed"}" d="${d}"/>`);
    for (let i = 0; i < BIASES.length; i += 4) parts.push(`<circle class="bg-dot bg-${CELL_COLOR[s.cell]}" cx="${x(BIASES[i]).toFixed(1)}" cy="${y(s.values[i]).toFixed(1)}" r="3"/>`);
  }
  const at = (cell: Cell, rho: number, b: number) => sci(all.find((s) => s.cell === cell && s.rho === rho)!.values[BIASES.indexOf(b)]);
  const label = `Gradient norm ${K_READ} steps back, relative to the loss, against the carry-gate bias b on a log scale. At ρ = 0.9: LSTM ${at("lstm", 0.9, 0)} at b = 0 and ${at("lstm", 0.9, 2)} at b = 2; GRU ${at("gru", 0.9, 0)} and ${at("gru", 0.9, 2)}; vanilla RNN ${at("vanilla", 0.9, 0)} at every b.`;
  return `<svg class="bg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export function gatedTable(all: Sweep[]): string {
  const cols: [number, number][] = [
    [0.9, 0],
    [0.9, 2],
    [2, 2],
  ];
  const head = cols.map(([rho, b]) => `<th scope="col">ρ = ${rho}, b = ${b}</th>`).join("");
  const rows = CELLS.map((cell) => {
    const cells = cols.map(([rho, b]) => `<td>${sci(all.find((s) => s.cell === cell && s.rho === rho)!.values[BIASES.indexOf(b)])}</td>`).join("");
    return `<tr><th scope="row"><i class="bg-sw bg-sw-${CELL_COLOR[cell]}"></i>${NAMES[cell]}</th>${cells}</tr>`;
  }).join("");
  return `<table class="bg-table"><thead><tr><th scope="col">k = ${K_READ}</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

export interface Props {
  preset?: string;
}

/** The whole figure, rendered at build time from a preset. */
export function render(props: Props = {}): string {
  const preset = presetById(props.preset);
  if (preset.id === "gated") {
    const all = sweeps();
    const legend = [
      ...CELLS.map((c) => `<span class="bg-key bg-key-${CELL_COLOR[c]}">— ${NAMES[c]}</span>`),
      `<span class="bg-key">solid ρ = 0.9, dashed ρ = 2</span>`,
    ].join("");
    return [
      `<figure class="bg" data-preset="gated">`,
      `<div class="bg-legend" aria-hidden="true">${legend}</div>`,
      gatedChart(all),
      `<div class="bg-scroll">${gatedTable(all)}</div>`,
      `<figcaption>Simulation run at build time: untrained cells with ${N} units over ${T} steps, every recurrent matrix ρQ with Q random orthogonal, input drive of standard deviation ${DRIVE} on every pre-activation. The LSTM's forget gate has bias +b and the GRU's update gate −b, so at zero input both carry σ(b) of the old state; the vanilla RNN has no gate, so its lines are flat. The y value is |∂L/∂s<sub>T−${K_READ}</sub>| / |∂L/∂s<sub>T</sub>| for L = w·h<sub>T</sub>, at b = 0, 0.25, …, 4; the LSTM's state is (hₜ, cₜ). Gradients are computed by hand-written backpropagation through time.</figcaption>`,
      `</figure>`,
    ].join("");
  }
  const results = RHOS.map((rho) => run("vanilla", params(rho, 0)));
  return [
    `<figure class="bg" data-preset="vanilla">`,
    `<div class="bg-legend" aria-hidden="true"><span class="bg-key">— measured</span><span class="bg-key">- - bound ρᵏ, same color</span></div>`,
    vanillaChart(results, RHOS),
    `<div class="bg-scroll">${vanillaTable(results, RHOS)}</div>`,
    `<figcaption>Simulation run at build time: an untrained tanh RNN with ${N} units over ${T} steps, recurrent matrix ρQ with Q random orthogonal (every singular value is ρ), input drive of standard deviation ${DRIVE}, once for each ρ in the table with the same Q and inputs. The y value is |∂L/∂hₜ| / |∂L/∂h<sub>T</sub>| for L = w·h<sub>T</sub>, computed by hand-written backpropagation through time and drawn between 10⁻¹² and 10⁸. Mean tanh′ is the average over every unit and step of the forward run.</figcaption>`,
    `</figure>`,
  ].join("");
}

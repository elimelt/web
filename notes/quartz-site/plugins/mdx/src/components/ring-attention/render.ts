// Markup for the ring-attention stepper: controls, the S x S score grid with
// rows and columns grouped by rank, a per-rank table for the current ring
// step, the online-softmax state of one query row, and a summary that
// compares the result with direct softmax attention and counts the work per
// rank. The build renders the finished run (all N steps); client.ts reruns
// the model when a control changes.

import { esc, num } from "../../shared/format";
import { closedForm, critical, inputs, LAYOUTS, run, totals, type Layout, type Run } from "./model";

export interface Props {
  n?: number;
  layout?: string;
  causal?: boolean | string;
  step?: number;
  row?: number;
  seed?: number;
  caption?: string;
}

export interface State {
  N: number;
  kind: Layout;
  causal: boolean;
  /** Ring steps completed, 0..N. */
  step: number;
  /** Selected query position. */
  row: number;
  seed: number;
}

export const S = 32;
export const D = 4;
export const RANKS = [2, 4, 8] as const;

const NAMES: Record<Layout, string> = { contiguous: "Contiguous", zigzag: "Zigzag", striped: "Striped" };

export function stateFrom(props: Props): State {
  const N = (RANKS as readonly number[]).includes(Number(props.n)) ? Number(props.n) : 4;
  const kind = (LAYOUTS as readonly string[]).includes(String(props.layout)) ? (props.layout as Layout) : "contiguous";
  const causal = !(props.causal === false || props.causal === "false");
  const stepIn = typeof props.step === "number" && Number.isFinite(props.step) ? Math.round(props.step) : N;
  const rowIn = typeof props.row === "number" && Number.isFinite(props.row) ? Math.round(props.row) : S - 1;
  return {
    N,
    kind,
    causal,
    step: Math.min(N, Math.max(0, stepIn)),
    row: Math.min(S - 1, Math.max(0, rowIn)),
    seed: typeof props.seed === "number" ? props.seed >>> 0 : 7,
  };
}

const cache = new Map<string, Run>();
export function runFor(s: State): Run {
  const key = `${s.seed}:${s.N}:${s.causal}:${s.kind}`;
  let r = cache.get(key);
  if (!r) {
    r = run(inputs(s.seed, S, D), s.N, s.causal, s.kind);
    cache.set(key, r);
  }
  return r;
}

/** "0–7, 24–31" for a sorted list of positions; strided lists as "1, 5, 9, …, 29". */
export function ranges(pos: number[]): string {
  const sorted = [...pos].sort((a, b) => a - b);
  const parts: string[] = [];
  let a = sorted[0];
  let b = a;
  for (const p of sorted.slice(1)) {
    if (p === b + 1) b = p;
    else {
      parts.push(a === b ? `${a}` : `${a}–${b}`);
      a = b = p;
    }
  }
  parts.push(a === b ? `${a}` : `${a}–${b}`);
  if (parts.length > 3) return `${sorted[0]}, ${sorted[1]}, ${sorted[2]}, …, ${sorted[sorted.length - 1]}`;
  return parts.join(", ");
}

const CELL = 10;
const LEFT = 30;
const TOP = 18;

/** The score grid: rows are query tokens and columns key tokens, both in rank order. */
export function gridSvg(s: State, r: Run): string {
  const order = r.lay.flat();
  const idx = new Array<number>(S);
  order.forEach((p, i) => (idx[p] = i));
  const cur = s.step - 1;
  const cls = (q: number, k: number): string => {
    const st = r.step[q][k];
    if (st < 0) return "";
    if (st < cur) return "done";
    if (st === cur) return "now";
    return "todo";
  };
  const paths: Record<string, string[]> = { done: [], now: [], todo: [] };
  order.forEach((q, i) => {
    let j = 0;
    while (j < S) {
      const c = cls(q, order[j]);
      let e = j + 1;
      while (e < S && cls(q, order[e]) === c) e++;
      if (c) paths[c].push(`M${LEFT + j * CELL} ${TOP + i * CELL}h${(e - j) * CELL}v${CELL}h${-(e - j) * CELL}z`);
      j = e;
    }
  });
  const W = LEFT + S * CELL + 2;
  const H = TOP + S * CELL + 2;
  const c = S / s.N;
  const parts: string[] = [];
  // Rank bands: alternate shading behind the label column and the top labels.
  for (let k = 0; k < s.N; k++) {
    const y = TOP + k * c * CELL;
    const x = LEFT + k * c * CELL;
    parts.push(`<rect class="ra-band${k % 2}" x="0" y="${y}" width="${LEFT - 3}" height="${c * CELL}"/>`);
    parts.push(`<text class="ra-lab" x="${(LEFT - 3) / 2}" y="${y + (c * CELL) / 2}">r${k}</text>`);
    parts.push(`<rect class="ra-band${k % 2}" x="${x}" y="0" width="${c * CELL}" height="${TOP - 3}"/>`);
    parts.push(`<text class="ra-lab" x="${x + (c * CELL) / 2}" y="${(TOP - 3) / 2}">${s.N <= 4 || c * CELL >= 30 ? `K/V r${k}` : `r${k}`}</text>`);
  }
  parts.push(`<rect class="ra-bg" x="${LEFT}" y="${TOP}" width="${S * CELL}" height="${S * CELL}"/>`);
  for (const k of ["todo", "done", "now"]) if (paths[k].length) parts.push(`<path class="ra-${k}" d="${paths[k].join("")}"/>`);
  // Grid lines between ranks.
  for (let k = 1; k < s.N; k++) {
    const t = k * c * CELL;
    parts.push(`<path class="ra-rule" d="M${LEFT} ${TOP + t}h${S * CELL}M${LEFT + t} ${TOP}v${S * CELL}"/>`);
  }
  // The block each rank works on at the current step.
  if (cur >= 0 && cur < s.N) {
    for (let k = 0; k < s.N; k++) {
      const src = (k - cur + s.N) % s.N;
      parts.push(`<rect class="ra-block" x="${LEFT + src * c * CELL}" y="${TOP + k * c * CELL}" width="${c * CELL}" height="${c * CELL}"/>`);
    }
  }
  parts.push(`<rect class="ra-sel" x="${LEFT - 2}" y="${TOP + idx[s.row] * CELL}" width="${S * CELL + 4}" height="${CELL}"/>`);
  return `<svg class="ra-grid" viewBox="0 0 ${W} ${H}" role="img" aria-label="Score entries of a ${S}-token sequence on ${s.N} ranks after ${s.step} of ${s.N} ring steps">${parts.join("")}</svg>`;
}

function rankTable(s: State, r: Run): string {
  const cur = s.step - 1;
  const tot = r.lay.map((_, k) => r.entries.slice(0, s.step).reduce((a, row) => a + row[k], 0));
  const most = Math.max(1, ...totals(r));
  const rows = r.lay
    .map((pos, k) => {
      const src = cur >= 0 ? (k - cur + s.N) % s.N : null;
      const now = cur >= 0 ? r.entries[cur][k] : 0;
      return `<tr><td>r${k}</td><td>${esc(ranges(pos))}</td><td>${src === null ? "own" : `r${src}`}</td><td>${cur >= 0 ? now : "–"}</td><td><span class="ra-bar"><span style="width:${((tot[k] / most) * 100).toFixed(1)}%"></span></span>${tot[k]}</td></tr>`;
    })
    .join("");
  return `<div class="ra-scroll"><table class="ra-table"><thead><tr><th>Rank</th><th>Positions</th><th>K/V held</th><th>This step</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function rowTrace(s: State, r: Run): string {
  const q = s.row;
  const own = r.owner[q];
  const lines: string[] = [];
  for (let i = 0; i < s.N; i++) {
    const src = (own - i + s.N) % s.N;
    const keys = r.lay[src].filter((k) => r.step[q][k] === i).length;
    const st = r.trace[q][i];
    const shown = i < s.step;
    lines.push(
      `<tr class="${shown ? (i === s.step - 1 ? "ra-cur" : "") : "ra-future"}"><td>${i + 1}</td><td>r${src}</td><td>${keys}</td><td>${shown ? (st.m === null ? "−∞" : num(st.m, 3)) : ""}</td><td>${shown ? num(st.l, 3) : ""}</td></tr>`,
    );
  }
  return `<p class="ra-sub">Query position ${q} (rank r${own}): state after each step</p><div class="ra-scroll"><table class="ra-table ra-trace"><thead><tr><th>Step</th><th>K/V of</th><th>Keys used</th><th>Max m</th><th>Normalizer l</th></tr></thead><tbody>${lines.join("")}</tbody></table></div>`;
}

function summary(s: State, r: Run): string {
  const tot = totals(r);
  const mean = tot.reduce((a, b) => a + b, 0) / s.N;
  const crit = critical(r);
  const cf = closedForm(s.kind, S, s.N, s.causal);
  const agrees = cf.critical === crit && cf.totals.every((t, k) => t === tot[k]);
  const done =
    s.step === s.N
      ? `After all ${s.N} steps, the largest difference between the ring output and direct softmax attention over all ${S} × ${D} output values is ${r.maxDiff === 0 ? "0" : r.maxDiff.toExponential(1).replace("-", "−")}.`
      : `The outputs are final after step ${s.N}; ${s.N - s.step} step${s.N - s.step === 1 ? "" : "s"} remain.`;
  return `<p>${done} Over the whole run the busiest rank computes ${Math.max(...tot)} score entries against a mean of ${num(mean, 1)} (ratio ${num(Math.max(...tot) / mean, 2)}). In lockstep, each step lasts as long as its busiest rank, so the ring takes ${crit} entry-times, ${num(crit / mean, 2)} times the mean${agrees ? "; both match the closed forms" : ""}.</p>`;
}

export function bodyHtml(s: State): string {
  const r = runFor(s);
  return `<div class="ra-body"><div class="ra-left">${gridSvg(s, r)}<div class="ra-legend" aria-hidden="true"><span class="ra-key ra-k-done"></span>earlier steps <span class="ra-key ra-k-now"></span>this step <span class="ra-key ra-k-todo"></span>later steps <span class="ra-key ra-k-mask"></span>masked</div></div><div class="ra-right">${rankTable(s, r)}${rowTrace(s, r)}</div></div><div class="ra-summary">${summary(s, r)}</div>`;
}

function group(name: string, label: string, options: [string, string][], value: string, interactive: boolean): string {
  const btns = options
    .map(([v, text]) => `<button type="button" name="${name}" value="${v}" aria-pressed="${v === value}"${interactive ? "" : " disabled"}>${text}</button>`)
    .join("");
  return `<div class="ra-group" role="group" aria-label="${label}"><span>${label}</span>${btns}</div>`;
}

export function controlsHtml(s: State, interactive: boolean): string {
  const dis = interactive ? "" : " disabled";
  return `<div class="ra-controls">
${group("n", "Ranks", RANKS.map((n) => [String(n), String(n)]), String(s.N), interactive)}
${group("layout", "Layout", LAYOUTS.map((k) => [k, NAMES[k]]), s.kind, interactive)}
${group("causal", "Mask", [["true", "Causal"], ["false", "None"]], String(s.causal), interactive)}
</div>
<div class="ra-stepper"><button type="button" name="back"${dis}>Back</button><label class="ra-slider"><span>Ring steps done <output name="step">${s.step} of ${s.N}</output></span><input type="range" name="step" min="0" max="${s.N}" step="1" value="${s.step}"${dis}></label><button type="button" name="next"${dis}>Next</button><label class="ra-slider"><span>Query position <output name="row">${s.row}</output></span><input type="range" name="row" min="0" max="${S - 1}" step="1" value="${s.row}"${dis}></label></div>`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  return `<figure class="ra" data-state="${esc(JSON.stringify(s))}">
<div data-part="controls">${controlsHtml(s, false)}</div>
<div data-part="body">${bodyHtml(s)}</div>
<figcaption>${esc(props.caption ?? `Simulation in the browser: ring attention over ${S} tokens with seeded random Q, K and V (one head, dimension ${D}), using the online-softmax recurrence. Rows are query tokens and columns key tokens, both grouped by the rank that holds them; outlined blocks are the (local Q, held K/V) pairs of the current step. Click a row or use the slider to follow one query.`)}</figcaption>
</figure>`;
}

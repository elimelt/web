// Markup for the speculative decoding speedup figure, a static figure. Four
// charts against draft length, one column per temperature (T = 1, greedy) and
// one row per quantity (tokens per target pass, wall-clock speedup at batch 1),
// each with both texts; then a table of the speedup predicted at each batch
// size from the measured forward-pass costs. Everything comes from
// results.json through ../spec-decode/model.ts.

import { esc, num } from "../../shared/format";
import { decodingAlpha, domainLabel, domains, expectedTokens, measuredCosts, results, type Domain } from "../spec-decode/model";

export type Temp = "1" | "0";
export const TEMPS: Temp[] = ["1", "0"];
export const TEMP_LABEL: Record<Temp, string> = { "1": "Temperature 1", "0": "Greedy" };
export const BATCHES = ["1", "4", "16", "64"];

export const W = 320;
export const H = 220;
const M = { left: 38, right: 10, top: 26, bottom: 34 };

const DOMAIN_CLASS: Record<Domain, string> = { code: "sdsp-c0", prose: "sdsp-c1" };

export const gammas = (): number[] => results.run_setup.gammas;
const fine = (): number[] => {
  const g = gammas();
  return Array.from({ length: (g[g.length - 1] - 1) * 4 + 1 }, (_, i) => 1 + i / 4);
};

export const runKey = (d: Domain, t: Temp) => `${d}_T${t}`;

interface Pt {
  g: number;
  y: number;
  lo?: number;
  hi?: number;
}

interface Series {
  points: Pt[];
  cls: string;
  kind: "formula" | "formula2" | "pred" | "meas";
}

/** Predicted speedup: measured tokens per pass over the measured cost of a round, in target steps. */
export function predicted(key: string, batch: string): Pt[] {
  const run = results.runs[key];
  const c = measuredCosts(batch);
  return gammas().map((g) => ({ g, y: run.gamma[g].tokens_per_round / (g * c.c + c.v(g)) }));
}

export function tokenSeries(d: Domain, t: Temp): Series[] {
  const key = runKey(d, t);
  const run = results.runs[key];
  const cls = DOMAIN_CLASS[d];
  return [
    { points: fine().map((g) => ({ g, y: expectedTokens(results.alpha[key].mean, g) })), cls, kind: "formula" },
    { points: fine().map((g) => ({ g, y: expectedTokens(decodingAlpha(key), g) })), cls, kind: "formula2" },
    {
      points: gammas().map((g) => {
        const r = run.gamma[g];
        return { g, y: r.tokens_per_round, lo: r.tokens_per_round - 2 * r.tokens_per_round_se, hi: r.tokens_per_round + 2 * r.tokens_per_round_se };
      }),
      cls,
      kind: "meas",
    },
  ];
}

export function speedSeries(d: Domain, t: Temp): Series[] {
  const key = runKey(d, t);
  const run = results.runs[key];
  const c = measuredCosts("1");
  const cls = DOMAIN_CLASS[d];
  return [
    // Theorem 3.8 with the acceptance rate seen while decoding and the measured draft cost.
    { points: fine().map((g) => ({ g, y: expectedTokens(decodingAlpha(key), g) / (g * c.c + 1) })), cls, kind: "formula2" },
    { points: predicted(key, "1"), cls, kind: "pred" },
    { points: gammas().map((g) => ({ g, y: run.gamma[g].speedup, lo: run.gamma[g].speedup_q25, hi: run.gamma[g].speedup_q75 })), cls, kind: "meas" },
  ];
}

const top = (series: Series[], step: number) => Math.ceil(Math.max(...series.flatMap((s) => s.points.map((p) => p.hi ?? p.y))) / step) * step;

/** The y-axis tops shared by each row of charts. */
export function rowTops(): { tokens: number; speed: number } {
  const tok = TEMPS.flatMap((t) => domains.flatMap((d) => tokenSeries(d, t)));
  const sp = TEMPS.flatMap((t) => domains.flatMap((d) => speedSeries(d, t)));
  return { tokens: top(tok, 1), speed: top(sp, 0.5) };
}

export function chart(series: Series[], yMax: number, title: string, label: string, refY?: number): string {
  const g = gammas();
  const gMax = g[g.length - 1];
  const x = (v: number) => M.left + ((v - 1) / (gMax - 1)) * (W - M.left - M.right);
  const y = (v: number) => M.top + (1 - v / yMax) * (H - M.top - M.bottom);
  const f = (v: number) => v.toFixed(1);
  const parts: string[] = [];
  const step = yMax > 2.5 ? 1 : 0.5;
  for (let t = 0; t <= yMax + 1e-9; t += step) {
    parts.push(`<line class="sdsp-grid" x1="${M.left}" x2="${W - M.right}" y1="${f(y(t))}" y2="${f(y(t))}"/>`);
    parts.push(`<text class="sdsp-tick" x="${M.left - 5}" y="${f(y(t) + 4)}" text-anchor="end">${+t.toFixed(1)}</text>`);
  }
  for (const v of g) parts.push(`<text class="sdsp-tick" x="${f(x(v))}" y="${H - M.bottom + 15}" text-anchor="middle">${v}</text>`);
  parts.push(`<text class="sdsp-tick" x="${(M.left + W - M.right) / 2}" y="${H - 4}" text-anchor="middle">draft length γ</text>`);
  parts.push(`<text class="sdsp-title" x="${M.left - 30}" y="13">${esc(title)}</text>`);
  if (refY !== undefined) parts.push(`<line class="sdsp-ref" x1="${M.left}" x2="${W - M.right}" y1="${f(y(refY))}" y2="${f(y(refY))}"/>`);
  for (const s of series) {
    if (s.kind !== "meas") {
      const d = s.points.map((p, i) => `${i ? "L" : "M"}${f(x(p.g))} ${f(y(Math.min(p.y, yMax)))}`).join("");
      parts.push(`<path class="sdsp-${s.kind} ${s.cls}" d="${d}"/>`);
    }
  }
  for (const s of series) {
    if (s.kind !== "meas") continue;
    for (const p of s.points) {
      if (p.lo !== undefined && p.hi !== undefined)
        parts.push(`<line class="sdsp-err ${s.cls}" x1="${f(x(p.g))}" x2="${f(x(p.g))}" y1="${f(y(p.lo))}" y2="${f(y(Math.min(p.hi, yMax)))}"/>`);
      parts.push(`<circle class="sdsp-meas ${s.cls}" cx="${f(x(p.g))}" cy="${f(y(Math.min(p.y, yMax)))}" r="3.2"/>`);
    }
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="sdsp-chart" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

const list = (pick: (g: number) => number) => gammas().map((g) => `${num(pick(g), 2)} at γ = ${g}`).join(", ");

export function tokenChart(t: Temp, yMax = rowTops().tokens): string {
  const label =
    `Tokens per target pass, ${TEMP_LABEL[t].toLowerCase()}. ` +
    domains
      .map((d) => {
        const key = runKey(d, t);
        return `${domainLabel[d]}: α = ${num(results.alpha[key].mean, 2)} on held-out text and ${num(decodingAlpha(key), 2)} while decoding; measured ${list((g) => results.runs[key].gamma[g].tokens_per_round)}.`;
      })
      .join(" ");
  return chart(domains.flatMap((d) => tokenSeries(d, t)), yMax, "tokens per target pass", label);
}

export function speedChart(t: Temp, yMax = rowTops().speed): string {
  const label =
    `Wall-clock speedup over plain decoding at batch 1, ${TEMP_LABEL[t].toLowerCase()}. ` +
    domains.map((d) => `${domainLabel[d]}: measured ${list((g) => results.runs[runKey(d, t)].gamma[g].speedup)}.`).join(" ");
  return chart(domains.flatMap((d) => speedSeries(d, t)), yMax, "speedup, batch 1", label, 1);
}

export interface Best {
  y: number;
  g: number;
}

export function bestPredicted(key: string, batch: string): Best {
  return predicted(key, batch).reduce((a, b) => (b.y > a.y ? b : a));
}

export function batchTable(): string {
  const cols = domains.flatMap((d) => TEMPS.map((t) => ({ d, t })));
  const head = cols.map(({ d, t }) => `<th scope="col">${domainLabel[d]}<small>${t === "1" ? "T = 1" : "greedy"}</small></th>`).join("");
  const rows = BATCHES.map((b) => {
    const c = measuredCosts(b);
    const cells = cols.map(({ d, t }) => {
      const best = bestPredicted(runKey(d, t), b);
      return `<td>${num(best.y, 2)}× <span class="sdsp-g">γ = ${best.g}</span></td>`;
    });
    return `<tr><th scope="row">${b}</th><td>${num(c.c, 2)}</td>${cells.join("")}</tr>`;
  }).join("");
  return (
    `<table class="sdsp-table"><caption>Speedup predicted from the measured tokens per pass and the forward-pass costs measured at each batch size, at the best draft length</caption>` +
    `<thead><tr><th scope="col">Batch</th><th scope="col">c</th>${head}</tr></thead><tbody>${rows}</tbody></table>`
  );
}

export function render(): string {
  const tops = rowTops();
  const col = (t: Temp) => `<div class="sdsp-col"><p class="sdsp-head">${TEMP_LABEL[t]}</p>${tokenChart(t, tops.tokens)}${speedChart(t, tops.speed)}</div>`;
  const keys = domains.map((d) => `<span class="sdsp-key"><i class="sdsp-sw ${DOMAIN_CLASS[d]}"></i>${domainLabel[d]}</span>`).join("");
  return [
    `<figure class="sdsp">`,
    `<div class="sdsp-legend" aria-hidden="true">${keys}<span class="sdsp-key sdsp-k-meas">measured (±2 SE; speedup: quartiles)</span><span class="sdsp-key sdsp-k-formula">formula, α from held-out text</span><span class="sdsp-key sdsp-k-formula2">formula, α seen while decoding</span><span class="sdsp-key sdsp-k-pred">predicted from measured pass costs</span></div>`,
    `<div class="sdsp-grid2">${TEMPS.map(col).join("")}</div>`,
    `<div class="sdsp-scroll">${batchTable()}</div>`,
    `<figcaption>All points come from measure.py on a 4-core CPU: 16 held-out prompts × 3 repeats, 128 new tokens each. Only batch 1 was decoded end to end; the table rescales the batch-1 tokens per pass by forward-pass times measured at each batch size. c is the cost of a draft step in target steps.</figcaption>`,
    `</figure>`,
  ].join("");
}

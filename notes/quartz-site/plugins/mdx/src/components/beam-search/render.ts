// The beam search figure, static. The build replays the search at every width
// from 1 to kmax over the recorded log-probabilities, collects every distinct
// hypothesis that finished at some width, and draws them by length and summed
// log-probability, with the rule each final score uses to pick one. A table
// lists the same hypotheses and, for each width, which one each score picks.

import recorded from "../../../../../../content/ml/nlp/decoding-strategies-experiments/beam-figure.json";
import { esc, num } from "../../shared/format";
import { best, detok, length, prepare, search, type Data, type Hyp, type Prepared } from "./model";

export interface Finished {
  /** A, B, C, ... in order of length, then of summed log-probability. */
  letter: string;
  text: string;
  length: number;
  score: number;
  /** Widths at which the search finished this hypothesis. */
  widths: number[];
}

export interface Summary {
  hyps: Finished[];
  /** For widths 1..kmax, the index into hyps that each score picks. */
  raw: number[];
  norm: number[];
}

export function summarize(p: Prepared): Summary {
  const byKey = new Map<string, { h: Hyp; widths: number[] }>();
  const runs = Array.from({ length: p.data.kmax }, (_, i) => search(p, i + 1).finished);
  runs.forEach((fin, i) => {
    for (const h of fin) {
      const key = h.tokens.join(",");
      const seen = byKey.get(key);
      if (seen) seen.widths.push(i + 1);
      else byKey.set(key, { h, widths: [i + 1] });
    }
  });
  const list = [...byKey.values()].sort((a, b) => length(a.h) - length(b.h) || b.h.score - a.h.score);
  const hyps = list.map(({ h, widths }, i) => ({
    letter: String.fromCharCode(65 + i),
    text: detok(p.data.vocab, h.tokens),
    length: length(h),
    score: h.score,
    widths,
  }));
  const index = (h: Hyp) => list.findIndex((x) => x.h.tokens.join(",") === h.tokens.join(","));
  return {
    hyps,
    raw: runs.map((fin) => index(fin[best(fin, "raw")])),
    norm: runs.map((fin) => index(fin[best(fin, "norm")])),
  };
}

/** 1, 2, 3, 5 -> "1–3, 5". */
export function ranges(ws: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < ws.length; ) {
    let j = i;
    while (j + 1 < ws.length && ws[j + 1] === ws[j] + 1) j++;
    out.push(j - i >= 2 ? `${ws[i]}–${ws[j]}` : ws.slice(i, j + 1).join(", "));
    i = j + 1;
  }
  return out.join(", ");
}

// ---- the chart: summed log-probability against length -------------------------
const W = 640;
const H = 300;
const M = { left: 58, right: 20, top: 16, bottom: 44 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

function chart(s: Summary): string {
  const lens = s.hyps.map((h) => h.length);
  const scores = s.hyps.map((h) => h.score);
  const x0 = Math.min(...lens) - 2;
  const x1 = Math.max(...lens) + 2;
  const y1 = Math.ceil(Math.max(...scores)) + 1;
  const y0 = Math.floor(Math.min(...scores)) - 1;
  const xOf = (v: number) => M.left + ((v - x0) / (x1 - x0)) * PW;
  const yOf = (v: number) => M.top + ((y1 - v) / (y1 - y0)) * PH;
  const out: string[] = [];
  for (let v = Math.ceil(y0 / 2) * 2; v <= y1; v += 2) {
    const y = yOf(v).toFixed(1);
    out.push(`<line class="bs-grid" x1="${M.left}" x2="${W - M.right}" y1="${y}" y2="${y}"/>`);
    out.push(`<text class="bs-tick" x="${M.left - 7}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${num(v, 0)}</text>`);
  }
  for (let v = Math.ceil(x0 / 2) * 2; v <= x1; v += 2) {
    out.push(`<text class="bs-tick" x="${xOf(v).toFixed(1)}" y="${H - M.bottom + 17}" text-anchor="middle">${v}</text>`);
  }
  out.push(
    `<line class="bs-axis" x1="${M.left}" x2="${M.left}" y1="${M.top}" y2="${H - M.bottom}"/>`,
    `<line class="bs-axis" x1="${M.left}" x2="${W - M.right}" y1="${H - M.bottom}" y2="${H - M.bottom}"/>`,
    `<text class="bs-title" x="${M.left + PW / 2}" y="${H - 6}" text-anchor="middle">length in tokens, counting &lt;/s&gt;</text>`,
    `<text class="bs-title" transform="translate(14 ${M.top + PH / 2}) rotate(-90)" text-anchor="middle">summed log p</text>`,
  );
  // The raw score picks the highest point: every point lies on or below this line.
  const r = s.hyps[s.raw[s.raw.length - 1]];
  const ry = yOf(r.score).toFixed(1);
  out.push(`<line class="bs-rule bs-rule-raw" x1="${M.left}" x2="${W - M.right}" y1="${ry}" y2="${ry}"/>`);
  out.push(`<text class="bs-rlabel bs-raw" x="${W - M.right - 2}" y="${(+ry - 6).toFixed(1)}" text-anchor="end">best raw log p, ${num(r.score, 2)}</text>`);
  // The per-token average picks the point on the shallowest ray from the origin.
  const n = s.hyps[s.norm[s.norm.length - 1]];
  const slope = n.score / n.length;
  const xa = Math.max(x0, y1 / slope);
  const xb = Math.min(x1, y0 / slope);
  out.push(`<line class="bs-rule bs-rule-norm" x1="${xOf(xa).toFixed(1)}" y1="${yOf(slope * xa).toFixed(1)}" x2="${xOf(xb).toFixed(1)}" y2="${yOf(slope * xb).toFixed(1)}"/>`);
  out.push(`<text class="bs-rlabel bs-norm" x="${(xOf(xb) - 4).toFixed(1)}" y="${(yOf(slope * xb) - 8).toFixed(1)}" text-anchor="end">best per token, ${num(slope, 3)}</text>`);
  s.hyps.forEach((h, i) => {
    const x = xOf(h.length);
    const y = yOf(h.score);
    // Two hypotheses of one length within half a unit share a column: the lower one is labelled on the left.
    const left = s.hyps.some((o, j) => j !== i && o.length === h.length && Math.abs(o.score - h.score) < 0.6 && o.score > h.score);
    const cls = i === s.raw[s.raw.length - 1] ? " bs-raw" : i === s.norm[s.norm.length - 1] ? " bs-norm" : "";
    out.push(`<circle class="bs-pt${cls}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"><title>${esc(`${h.letter}: ${h.length} tokens, log p ${num(h.score, 2)}`)}</title></circle>`);
    out.push(`<text class="bs-plabel${cls}" x="${(x + (left ? -9 : 9)).toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${left ? "end" : "start"}">${h.letter}</text>`);
  });
  const label = `Summed log-probability against length for the ${s.hyps.length} hypotheses that finished at some width from 1 to ${s.raw.length}. The raw score picks ${r.letter} (${r.length} tokens, ${num(r.score, 2)}); the per-token average picks ${n.letter} (${n.length} tokens, ${num(n.score / n.length, 3)} per token).`;
  return `<svg class="bs-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${out.join("")}</svg>`;
}

// ---- the tables ---------------------------------------------------------------
function hypTable(s: Summary): string {
  const raw = s.raw[s.raw.length - 1];
  const norm = s.norm[s.norm.length - 1];
  const rows = s.hyps.map((h, i) => {
    const cls = i === raw ? ` class="bs-raw"` : i === norm ? ` class="bs-norm"` : "";
    return `<tr${cls}><th scope="row">${h.letter}</th><td class="bs-text">${esc(h.text)}</td><td>${h.length}</td><td>${num(h.score, 2)}</td><td>${num(h.score / h.length, 3)}</td><td>${ranges(h.widths)}</td></tr>`;
  });
  return `<table class="bs-table"><thead><tr><th></th><th scope="col">Finished hypothesis</th><th scope="col">tokens</th><th scope="col">log p</th><th scope="col">per token</th><th scope="col">widths</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

function pickTable(s: Summary): string {
  const head = s.raw.map((_, i) => `<th scope="col">${i + 1}</th>`).join("");
  const row = (label: string, cls: string, picks: number[]) =>
    `<tr><th scope="row">${label}</th>${picks.map((i) => `<td class="${cls}">${s.hyps[i].letter}</td>`).join("")}</tr>`;
  return `<table class="bs-picks"><thead><tr><th scope="col">Beam width</th>${head}</tr></thead><tbody>${row("raw log p picks", "bs-raw", s.raw)}${row("per token picks", "bs-norm", s.norm)}</tbody></table>`;
}

export interface Props {
  [key: string]: unknown;
}

export function render(_props: Props = {}): string {
  const p = prepare(recorded as unknown as Data);
  const s = summarize(p);
  const d = p.data;
  return `<figure class="bs">
<dl class="bs-src"><dt>Source</dt><dd>${esc(d.source)}</dd><dt>Reference</dt><dd>${esc(d.reference)}</dd></dl>
${chart(s)}
${pickTable(s)}
${hypTable(s)}
<figcaption>Beam search replayed at widths 1 to ${d.kmax} over next-token log-probabilities recorded from the OpenNMT-py Transformer-base English–German model on newstest2021 line ${d.line}. Every hypothesis that finished at some width is shown once; "widths" lists the widths whose finished set contains it. The raw score picks the highest point. The per-token average picks the point on the shallowest line through the origin, since a point's average is the slope of that line. Length counts the end-of-sentence token.</figcaption>
</figure>`;
}

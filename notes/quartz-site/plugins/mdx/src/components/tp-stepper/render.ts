// Markup for the tensor-parallel MLP stepper: controls (ranks t, sequence
// parallelism, step), the current step's explanation, one card per rank with
// the tensors it holds, the collective of this step with its byte count, the
// running byte total against the closed form, and the equality check against
// the unsplit computation. The build renders a finished step with the
// controls disabled; client.ts redraws on every change.

import { esc, num } from "../../shared/format";
import { closedFormBytes, DEGREES, steps, totalBytes, type Degree, type Matrix, type Shown, type Step } from "./model";

export interface Props {
  t?: number;
  sp?: boolean | string;
  step?: number;
  caption?: string;
}

export interface State {
  t: Degree;
  sp: boolean;
  step: number;
}

export function stateFrom(props: Props): State {
  const t = (DEGREES as readonly number[]).includes(Number(props.t)) ? (Number(props.t) as Degree) : 2;
  const sp = props.sp === true || props.sp === "true";
  const n = steps(t, sp).length;
  const raw = typeof props.step === "number" && Number.isFinite(props.step) ? Math.round(props.step) : n;
  return { t, sp, step: Math.min(n, Math.max(1, raw)) - 1 };
}

const OPNAME = { all_reduce: "AllReduce", all_gather: "AllGather", reduce_scatter: "ReduceScatter" } as const;

/** Largest magnitude over the figure's tensors, for a stable color scale. */
const SCALE = 1.5;

function cell(v: number): string {
  const a = Math.min(1, Math.abs(v) / SCALE);
  const pct = Math.round(a * 70);
  const color = v >= 0 ? "--fig-orange" : "--fig-blue";
  return `<span style="background:color-mix(in srgb, var(${color}) ${pct}%, transparent)">${num(v, 2)}</span>`;
}

function matrix(m: Matrix): string {
  const c = m[0].length;
  return `<div class="tps-mat" style="--tps-cols:${c}">${m.flatMap((row) => row.map(cell)).join("")}</div>`;
}

function tensor(x: Shown): string {
  const shape = `${x.m.length}×${x.m[0].length}`;
  return `<div class="tps-tensor${x.fresh ? " tps-fresh" : ""}"><p class="tps-tname"><strong>${esc(x.name)}</strong> <span>${shape}, ${esc(x.kind)}</span></p>${matrix(x.m)}</div>`;
}

export function fmtBytes(b: number): string {
  return `${Number.isInteger(b) ? b : num(b, 1)} B`;
}

function errText(e: number): string {
  return e === 0 ? "0" : e.toExponential(1).replace("-", "−");
}

export function body(s: State): string {
  const st = steps(s.t, s.sp);
  const k = Math.min(s.step, st.length - 1);
  const cur: Step = st[k];
  const head = `<p class="tps-head" aria-live="polite"><span class="tps-phase">${cur.phase === "forward" ? "Forward" : "Backward"}, step ${k + 1} of ${st.length}.</span> <strong>${esc(cur.title)}</strong></p><p class="tps-text">${esc(cur.text)}</p>`;
  const coll = cur.collective
    ? `<p class="tps-coll"><strong>${OPNAME[cur.collective.op]}</strong> of ${esc(cur.collective.what)}: each rank sends ${esc(cur.collective.formula)} = <strong>${fmtBytes(cur.collective.bytesPerRank)}</strong> in a ring.</p>`
    : `<p class="tps-coll tps-none">No communication in this step.</p>`;
  const cards = cur.ranks
    .map((ts, i) => `<div class="tps-rank"><p class="tps-rname">${s.t === 1 ? "One device" : `Rank ${i + 1}`}</p>${ts.map(tensor).join("")}</div>`)
    .join("");
  const done = st.slice(0, k + 1).filter((x) => x.collective);
  const rowsHtml = done
    .map((x) => `<tr><td>${x.phase === "forward" ? "fwd" : "bwd"}</td><td>${OPNAME[x.collective!.op]} ${esc(x.collective!.what)}</td><td>${fmtBytes(x.collective!.bytesPerRank)}</td></tr>`)
    .join("");
  const total = totalBytes(st, k);
  const closed = closedFormBytes(s.t, s.sp);
  const last = k === st.length - 1;
  const totalLine =
    s.t === 1
      ? "One device: no collectives."
      : `Sent per rank so far: <strong>${fmtBytes(total)}</strong>${last ? `; closed form for the whole pass, ${s.sp ? "5" : "4"} × (t − 1)/t · s·h · 4 B = ${fmtBytes(closed)}` : ` of ${fmtBytes(closed)} for the whole pass`}.`;
  const table = done.length
    ? `<table class="tps-table"><thead><tr><th>Pass</th><th>Collective</th><th>Bytes per rank</th></tr></thead><tbody>${rowsHtml}</tbody></table>`
    : "";
  const checks = cur.check
    ? `<ul class="tps-check">${cur.check.map((c) => `<li>max |error| of ${esc(c.label)}: <strong>${errText(c.maxAbsErr)}</strong></li>`).join("")}</ul>`
    : "";
  return `${head}${coll}<div class="tps-ranks tps-t${s.t}" style="--tps-t:${s.t}">${cards}</div>${checks}<div class="tps-bytes">${table}<p class="tps-total">${totalLine}</p></div>`;
}

export function controls(s: State, interactive: boolean): string {
  const dis = interactive ? "" : " disabled";
  const n = steps(s.t, s.sp).length;
  const tb = DEGREES.map((d) => `<button type="button" name="t-${d}" aria-pressed="${d === s.t}"${dis}>${d}</button>`).join("");
  return `<div class="tps-group" role="group" aria-label="Tensor-parallel degree"><span class="tps-label">Ranks t</span>${tb}</div>
<label class="tps-sp"><input type="checkbox" name="sp"${s.sp ? " checked" : ""}${dis}> Sequence parallelism</label>
<div class="tps-group tps-nav"><button type="button" name="back"${dis}>Back</button><button type="button" name="next"${dis}>Next</button><output name="pos">${s.step + 1} / ${n}</output></div>`;
}

export function render(props: Props = {}): string {
  const s = stateFrom(props);
  return `<figure class="tps" data-state="${esc(JSON.stringify(s))}">
<div class="tps-controls" data-part="controls">${controls(s, false)}</div>
<div data-part="body">${body(s)}</div>
<p class="tps-legend">Cell colors mark sign, orange positive and blue negative. A framed tensor is new in this step. Bytes are what one rank sends in a ring implementation, counting 4-byte FP32 elements; t = 1 is the unsplit reference.</p>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}

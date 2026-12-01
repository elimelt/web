// Markup for the stale load board figure: ten servers under three dispatch
// policies fed the same arrivals, with the board each policy reads, and the
// mean response time of each policy over a longer run at the same settings.

import { esc } from "../../shared/format";
import { batch, POLICIES, POLICY_LABEL, Run, type Params, type Summary } from "./model";

export interface Props {
  T?: unknown;
  rho?: unknown;
}

export const N = 10;
export const T_STEPS = [0, 0.5, 1, 2, 5, 10, 20];
export const RHO_STEPS = [0.5, 0.7, 0.8, 0.9, 0.95];
export const WARM_TIME = 12; // the live view opens this far into a run
export const SEED = 11;
export const BATCH = { jobs: 15000, warm: 1500, seeds: [1, 2] };

export const W = 600;
export const W_NARROW = 380;
export const NARROW_PX = 520;
const MAX_SHOW = 8; // squares drawn per server before a "+k" label

export interface State extends Params {}

export function initialState(props: Props): State {
  const pick = (v: unknown, steps: number[], d: number) => {
    const x = Number(v);
    return steps.includes(x) ? x : d;
  };
  return { n: N, T: pick(props.T, T_STEPS, 2), rho: pick(props.rho, RHO_STEPS, 0.9) };
}

export function newRun(s: State): Run {
  const run = new Run({ n: s.n, rho: s.rho, T: s.T }, SEED);
  run.advance(WARM_TIME);
  return run;
}

export const periodText = (T: number): string => (T === 0 ? "always current" : `every ${T} service time${T === 1 ? "" : "s"}`);
export const pctText = (rho: number): string => `${Math.round(rho * 100)}%`;

const f1 = (v: number): string => v.toFixed(1);

/** Averages BATCH.seeds runs; every policy sees the same arrivals within a seed. */
export function summaries(s: State): Summary[] {
  const acc = POLICIES.map((policy) => ({ policy, jobs: 0, mean: 0, p99: 0 }));
  for (const seed of BATCH.seeds) {
    const r = batch({ n: s.n, rho: s.rho, T: s.T }, BATCH.jobs, BATCH.warm, seed);
    r.forEach((x, k) => {
      acc[k].jobs += x.jobs;
      acc[k].mean += x.mean / BATCH.seeds.length;
      acc[k].p99 += x.p99 / BATCH.seeds.length;
    });
  }
  return acc;
}

// ---- live view -----------------------------------------------------------

export function clockText(run: Run): string {
  const t = `time ${run.t.toFixed(1)}`;
  return run.p.T === 0 ? `${t} · board always current` : `${t} · board refreshed ${run.boardAge().toFixed(1)} ago`;
}

export function live(run: Run, width = W): string {
  const narrow = width < W;
  const labelW = narrow ? 0 : 128;
  const rowH = narrow ? 92 : 78;
  const top = narrow ? 2 : 6;
  const unit = narrow ? 6.6 : 6.4;
  const H = top + rowH * POLICIES.length + 4;
  const colW = (width - labelW - 8) / N;
  const sq = Math.min(colW - 6, narrow ? 24 : 34);
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="sb-live" role="img" aria-label="Jobs at each of ten servers, and the queue length the load board shows, under three dispatch policies">`,
  ];
  run.servers.forEach((srv, k) => {
    const y0 = top + k * rowH;
    const base = y0 + rowH - 9;
    const labelY = narrow ? y0 + 8 : y0 + rowH / 2;
    out.push(`<text class="sb-label" x="${narrow ? 4 : 0}" y="${f1(labelY)}">${esc(POLICY_LABEL[srv.policy])}</text>`);
    out.push(`<line class="sb-base" x1="${labelW}" x2="${width - 4}" y1="${f1(base + 0.5)}" y2="${f1(base + 0.5)}"/>`);
    for (let i = 0; i < N; i++) {
      const cx = labelW + 4 + colW * (i + 0.5);
      const q = srv.queue(i);
      const shown = Math.min(q, MAX_SHOW);
      for (let j = 0; j < shown; j++) {
        const y = base - (j + 1) * unit;
        out.push(`<rect class="${j === 0 ? "sb-job sb-serving" : "sb-job"}" x="${f1(cx - sq / 2)}" y="${f1(y + 0.6)}" width="${f1(sq)}" height="${f1(unit - 1.2)}"/>`);
      }
      if (q > MAX_SHOW) {
        out.push(`<text class="sb-more" x="${f1(cx)}" y="${f1(base - MAX_SHOW * unit - 3)}" text-anchor="middle">+${q - MAX_SHOW}</text>`);
      }
      if (i === srv.last) {
        out.push(`<path class="sb-last" d="M${f1(cx)},${f1(base + 2)}l4,6h-8z"/>`);
      }
      const b = srv.board[i];
      const bv = run.p.T === 0 ? q : b;
      const by = base - Math.min(bv, MAX_SHOW + 0.6) * unit;
      out.push(`<line class="sb-board" x1="${f1(cx - sq / 2 - 3)}" x2="${f1(cx + sq / 2 + 3)}" y1="${f1(by)}" y2="${f1(by)}"/>`);
    }
  });
  out.push(`</svg>`);
  return out.join("");
}

// ---- result bars ---------------------------------------------------------

export function result(s: State, sums: Summary[], width = W): string {
  const narrow = width < W;
  const L = narrow ? 118 : 140;
  const R = narrow ? 70 : 150;
  const rowH = 26;
  const H = 8 + rowH * sums.length + 20;
  const max = Math.max(...sums.map((x) => x.mean));
  const x = (v: number) => L + ((width - L - R) * v) / max;
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="sb-bars" role="img" aria-label="Mean response time of each policy at the chosen settings">`,
  ];
  sums.forEach((r, k) => {
    const y = 8 + k * rowH;
    out.push(`<text class="sb-blabel" x="${L - 8}" y="${y + 15}" text-anchor="end">${esc(POLICY_LABEL[r.policy])}</text>`);
    out.push(`<rect class="sb-bar sb-bar-${r.policy}" x="${L}" y="${y + 3}" width="${f1(Math.max(1, x(r.mean) - L))}" height="${rowH - 8}"/>`);
    const tail = narrow ? "" : ` <tspan class="sb-p99">p99 ${r.p99.toFixed(1)}</tspan>`;
    out.push(`<text class="sb-val" x="${f1(x(r.mean) + 6)}" y="${y + 15}">${r.mean.toFixed(2)}${tail}</text>`);
  });
  out.push(`<text class="sb-axis" x="${L}" y="${H - 4}">mean response time, in mean service times</text>`);
  out.push(`</svg>`);
  return out.join("");
}

export function resultNote(s: State): string {
  return `${N} servers at ${pctText(s.rho)} load, board ${periodText(s.T)}: ${BATCH.seeds.length} runs of ${BATCH.jobs.toLocaleString("en-US")} requests, computed in the page.`;
}

// ---- controls --------------------------------------------------------------

export function controls(s: State): string {
  const slider = (name: string, label: string, idx: number, max: number, out: string) =>
    `<label class="sb-slider"><span>${label} <output name="${name}-out">${esc(out)}</output></span>` +
    `<input type="range" name="${name}" min="0" max="${max}" step="1" value="${idx}" disabled></label>`;
  return (
    `<div class="sb-sliders">` +
    slider("T", "Board refreshed", T_STEPS.indexOf(s.T), T_STEPS.length - 1, periodText(s.T)) +
    slider("rho", "Load", RHO_STEPS.indexOf(s.rho), RHO_STEPS.length - 1, pctText(s.rho)) +
    `</div>`
  );
}

export const CAPTION =
  "Simulation (supermarket model): Poisson arrivals, exponential service, first-come first-served at each server. All three rows receive the same requests with the same sizes. Each block is a request at a server, the lowest one in service; the orange line is the queue length the board shows, which is what the dispatcher reads.";

export function render(props: Props): string {
  const s = initialState(props);
  const run = newRun(s);
  return (
    `<figure class="sb" data-t="${s.T}" data-rho="${s.rho}">` +
    `<form class="sb-controls">${controls(s)}</form>` +
    `<div class="sb-head"><span data-part="clock" class="sb-clock">${esc(clockText(run))}</span>` +
    `<span class="sb-buttons"><button type="button" name="play" disabled>Play</button>` +
    `<button type="button" name="step" disabled>Step</button></span></div>` +
    `<div class="sb-plot" data-part="live">${live(run)}</div>` +
    `<ul class="sb-legend"><li><span class="sb-key sb-key-job"></span>request at a server</li>` +
    `<li><span class="sb-key sb-key-board"></span>what the board shows</li><li><span class="sb-key sb-key-last"></span>latest request went here</li></ul>` +
    `<div class="sb-plot" data-part="result">${result(s, summaries(s))}</div>` +
    `<p class="sb-note" data-part="note">${esc(resultNote(s))}</p>` +
    `<figcaption>${esc(CAPTION)}</figcaption></figure>`
  );
}

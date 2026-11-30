// Markup for the congestion window figure: controls, the cwnd trace over time
// with the BDP and drop thresholds, a strip of phases per algorithm, and a
// readout of throughput and loss events computed by the model.

import { instancePrefix } from "../../shared/dom";
import { esc } from "../../shared/format";
import { mathisMbps, simulate, type Algo, type Phase, type Run } from "./model";

export interface Props {
  preset?: unknown;
  seconds?: unknown;
}

export type Show = Algo | "both";

export interface State {
  show: Show;
  rttMs: number;
  lossRate: number;
  ssthresh0: number;
  timeout: boolean;
  seconds: number;
  bufferBdp: number;
}

export const RTT_STEPS = [5, 10, 20, 40, 80, 160];
export const LOSS_STEPS = [0, 1e-5, 1e-4, 1e-3, 1e-2];
export const SSTHRESH_STEPS = [16, 32, 64, 128, 256, 512, Infinity];
export const RATE_MBPS = 100;

const PRESETS: Record<string, Omit<State, "seconds"> & { seconds: number }> = {
  default: { show: "both", rttMs: 20, lossRate: 0, ssthresh0: Infinity, timeout: false, seconds: 30, bufferBdp: 0.5 },
  "slow-start": { show: "reno", rttMs: 40, lossRate: 0, ssthresh0: 64, timeout: false, seconds: 4, bufferBdp: 0.5 },
  timeout: { show: "reno", rttMs: 40, lossRate: 0, ssthresh0: Infinity, timeout: true, seconds: 20, bufferBdp: 0.5 },
  "random-loss": { show: "both", rttMs: 40, lossRate: 1e-4, ssthresh0: Infinity, timeout: false, seconds: 60, bufferBdp: 0.5 },
  "long-rtt": { show: "both", rttMs: 160, lossRate: 0, ssthresh0: Infinity, timeout: false, seconds: 60, bufferBdp: 0.5 },
};

export function initialState(props: Props): State {
  const base = PRESETS[String(props.preset)] ?? PRESETS.default;
  const sec = Number(props.seconds);
  return { ...base, seconds: Number.isFinite(sec) && sec > 0 ? Math.min(sec, 120) : base.seconds };
}

/** The timeout event, when enabled, fires at 40% of the shown duration. */
export const timeoutAt = (s: State): number => (s.timeout ? Math.round(s.seconds * 0.4 * 10) / 10 : -1);

export function runs(s: State): { algo: Algo; run: Run }[] {
  const algos: Algo[] = s.show === "both" ? ["reno", "cubic"] : [s.show];
  return algos.map((algo) => ({
    algo,
    run: simulate({
      algo,
      rttMs: s.rttMs,
      rateMbps: RATE_MBPS,
      bufferBdp: s.bufferBdp,
      lossRate: s.lossRate,
      ssthresh0: s.ssthresh0,
      timeoutAt: timeoutAt(s),
      seconds: s.seconds,
      seed: 7,
    }),
  }));
}

// ---- formatting --------------------------------------------------------------

const f1 = (v: number): string => v.toFixed(1);
export const lossText = (p: number): string => (p === 0 ? "none" : `${+(p * 100).toPrecision(2)}%`);
export const ssthreshText = (v: number): string => (Number.isFinite(v) ? String(v) : "none");
const ALGO_NAME: Record<Algo, string> = { reno: "Reno", cubic: "CUBIC" };
const PHASE_NAME: Record<Phase, string> = {
  ss: "slow start",
  ca: "congestion avoidance",
  fr: "fast recovery",
  rto: "waiting for the RTO",
};

function niceStep(max: number): number {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= raw) return m * mag;
  return 10 * mag;
}

// ---- chart -------------------------------------------------------------------

export const W = 600;
export const W_NARROW = 400;
export const NARROW_PX = 520;

export function chart(s: State, width: number = W, idp = "tc"): string {
  const rs = runs(s);
  const narrow = width < 500;
  const L = narrow ? 40 : 48;
  const R = narrow ? 8 : 14;
  const T = 14;
  const plotH = narrow ? 190 : 210;
  const B = T + plotH;
  const stripH = 9;
  const stripGap = 5;
  const stripTop = B + 28;
  const H = stripTop + rs.length * (stripH + stripGap) + 4;
  const ref = rs[0].run;
  let yMax = ref.limit * 1.15;
  for (const { run } of rs) for (const p of run.points) yMax = Math.max(yMax, p.cwnd * 1.05);
  const x = (t: number): number => L + (Math.min(t, s.seconds) / s.seconds) * (width - L - R);
  const y = (w: number): number => B - (w / yMax) * plotH;
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="tc-chart" role="img" aria-label="Congestion window in packets over time for ${rs.map((r) => ALGO_NAME[r.algo]).join(" and ")}, with the bandwidth-delay product and the drop threshold marked">`,
    `<defs><clipPath id="${idp}-clip"><rect x="${L}" y="${T - 2}" width="${width - L - R}" height="${plotH + 2}"/></clipPath></defs>`,
  ];
  const step = niceStep(yMax);
  for (let v = 0; v <= yMax; v += step) {
    out.push(`<line class="tc-grid" x1="${L}" x2="${width - R}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`);
    out.push(`<text class="tc-tick" x="${L - 5}" y="${f1(y(v) + 4)}" text-anchor="end">${v}</text>`);
  }
  const tStep = niceStep(s.seconds);
  for (let t = 0; t <= s.seconds + 1e-9; t += tStep) {
    out.push(`<text class="tc-tick" x="${f1(x(t))}" y="${B + 14}" text-anchor="middle">${+t.toFixed(2)}</text>`);
  }
  out.push(`<text class="tc-axis" x="${width - R}" y="${B + 25}" text-anchor="end">seconds</text>`);
  out.push(`<text class="tc-axis" x="${L}" y="${T - 4}" text-anchor="start">cwnd (packets)</text>`);
  // thresholds
  const thr = (v: number, label: string, cls: string): void => {
    if (v > yMax) return;
    out.push(`<line class="tc-thr ${cls}" x1="${L}" x2="${width - R}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`);
    out.push(`<text class="tc-thr-label" x="${width - R - 2}" y="${f1(y(v) - 3)}" text-anchor="end">${label}</text>`);
  };
  thr(ref.bdp, `BDP ${Math.round(ref.bdp)}`, "tc-bdp");
  thr(ref.limit, `BDP + buffer ${Math.round(ref.limit)}`, "tc-limit");
  // RTO waits, shaded
  for (const { run } of rs) {
    for (const e of run.events) {
      if (e.kind !== "timeout" || e.rto === undefined) continue;
      out.push(`<rect class="tc-rto" x="${f1(x(e.t))}" y="${T}" width="${f1(Math.max(1.5, x(e.t + e.rto) - x(e.t)))}" height="${plotH}"/>`);
    }
  }
  // traces
  for (const { algo, run } of rs) {
    const d: string[] = [];
    const ss: string[] = [];
    run.points.forEach((p, i) => {
      d.push(`${i ? "L" : "M"}${f1(x(p.t))},${f1(y(p.cwnd))}`);
      d.push(`L${f1(x(p.t + p.dt))},${f1(y(p.cwnd))}`);
      if (rs.length === 1 && Number.isFinite(p.ssthresh) && p.ssthresh <= yMax) {
        ss.push(`${ss.length ? "L" : "M"}${f1(x(p.t))},${f1(y(p.ssthresh))}L${f1(x(p.t + p.dt))},${f1(y(p.ssthresh))}`);
      }
    });
    if (ss.length) out.push(`<path class="tc-ssthresh tc-${algo}" clip-path="url(#${idp}-clip)" d="${ss.join("")}"/>`);
    out.push(`<path class="tc-line tc-${algo}" clip-path="url(#${idp}-clip)" d="${d.join("")}"/>`);
  }
  // phase strips
  rs.forEach(({ algo, run }, i) => {
    const top = stripTop + i * (stripH + stripGap);
    out.push(`<text class="tc-strip-label" x="${L - 5}" y="${top + stripH - 1}" text-anchor="end">${ALGO_NAME[algo]}</text>`);
    let start = 0;
    const pts = run.points;
    for (let j = 1; j <= pts.length; j++) {
      if (j === pts.length || pts[j].phase !== pts[start].phase) {
        const a = pts[start];
        const last = pts[pts.length - 1];
        const end = j === pts.length ? Math.min(s.seconds, last.t + last.dt) : pts[j].t;
        out.push(`<rect class="tc-ph tc-ph-${a.phase}" x="${f1(x(a.t))}" y="${top}" width="${f1(Math.max(0.8, x(end) - x(a.t)))}" height="${stripH}"/>`);
        start = j;
      }
    }
  });
  out.push(`</svg>`);
  return out.join("");
}

export function legend(s: State): string {
  const rs = runs(s);
  const items: string[] = rs.map(({ algo }) => `<li><span class="tc-key tc-key-line tc-${algo}"></span>${ALGO_NAME[algo]} cwnd</li>`);
  if (rs.length === 1) items.push(`<li><span class="tc-key tc-key-dash tc-${rs[0].algo}"></span>ssthresh</li>`);
  const phases = new Set<Phase>();
  for (const { run } of rs) for (const p of run.points) phases.add(p.phase);
  for (const ph of ["ss", "ca", "fr", "rto"] as Phase[]) {
    if (phases.has(ph)) items.push(`<li><span class="tc-key tc-key-ph tc-ph-${ph}"></span>${PHASE_NAME[ph]}</li>`);
  }
  return items.join("");
}

// ---- readout -----------------------------------------------------------------

export function readout(s: State): string {
  const rs = runs(s);
  const head = `<tr><th></th>${rs.map(({ algo }) => `<th scope="col">${ALGO_NAME[algo]}</th>`).join("")}</tr>`;
  const row = (label: string, cell: (r: Run) => string): string =>
    `<tr><th scope="row">${label}</th>${rs.map(({ run }) => `<td>${cell(run)}</td>`).join("")}</tr>`;
  const rows = [
    row("Throughput", (r) => `<b>${r.throughputMbps.toFixed(1)}</b> Mbit/s <span class="tc-dim">(${(r.utilization * 100).toFixed(1)}%)</span>`),
    row("Mean cwnd", (r) => `${Math.round(r.meanCwnd)} packets`),
    row("Window reductions", (r) => String(r.congestionEvents)),
    row("Timeouts", (r) => (r.timeouts ? `${r.timeouts} <span class="tc-dim">(waited ${Math.round((r.events.find((e) => e.kind === "timeout")?.rto ?? 0) * 1000)} ms)</span>` : "0")),
  ];
  const notes: string[] = [];
  const bdp = rs[0].run.bdp;
  notes.push(`Link ${RATE_MBPS} Mbit/s, ${s.rttMs} ms RTT: BDP ${Math.round(bdp)} packets of 1,500 bytes, buffer ${Math.round(s.bufferBdp * bdp)} packets.`);
  if (s.lossRate > 0) {
    const m = mathisMbps(s.rttMs, s.lossRate);
    notes.push(
      `Mathis et al. predict ${m >= RATE_MBPS ? `more than the link rate (${m.toFixed(0)} Mbit/s)` : `${m.toFixed(1)} Mbit/s`} for Reno at ${lossText(s.lossRate)} loss and ${s.rttMs} ms.`,
    );
  }
  return `<table class="tc-table">${head}${rows.join("")}</table><p class="tc-note">${esc(notes.join(" "))}</p>`;
}

// ---- controls ----------------------------------------------------------------

const pressed = (on: boolean): string => `aria-pressed="${on}"`;

export function controls(s: State): string {
  const shows: [Show, string][] = [
    ["reno", "Reno"],
    ["cubic", "CUBIC"],
    ["both", "Both"],
  ];
  const btns = shows.map(([v, l]) => `<button type="button" name="show" value="${v}" ${pressed(s.show === v)} disabled>${l}</button>`).join("");
  const slider = (name: string, label: string, idx: number, max: number, out: string): string =>
    `<label class="tc-slider"><span>${label} <output name="${name}-out">${out}</output></span>` +
    `<input type="range" name="${name}" min="0" max="${max}" step="1" value="${idx}" disabled></label>`;
  return (
    `<div class="tc-row"><span class="tc-buttons">${btns}</span>` +
    `<button type="button" name="timeout" class="tc-toggle" ${pressed(s.timeout)} disabled>Timeout at ${f1(s.seconds * 0.4)} s</button></div>` +
    `<div class="tc-sliders">` +
    slider("rtt", "RTT", RTT_STEPS.indexOf(s.rttMs), RTT_STEPS.length - 1, `${s.rttMs} ms`) +
    slider("loss", "Random loss", LOSS_STEPS.indexOf(s.lossRate), LOSS_STEPS.length - 1, lossText(s.lossRate)) +
    slider("ssthresh", "Initial ssthresh", SSTHRESH_STEPS.indexOf(s.ssthresh0), SSTHRESH_STEPS.length - 1, ssthreshText(s.ssthresh0)) +
    `</div>`
  );
}

export const CAPTION =
  "Simulation, one round trip per step: one sender alone on a 100 Mbit/s bottleneck with a drop-tail buffer of half a BDP. Reno follows RFC 5681 and CUBIC follows RFC 9438 (C = 0.4, beta = 0.7). Each congestion event costs one window reduction and one round of recovery, as with SACK; HyStart, delayed ACKs and pacing are left out. The RTO comes from the RFC 6298 estimator with Linux's 200 ms floor. Checked against a separate packet-level simulator and the Mathis and RFC 9438 formulas.";

export function body(s: State, idp: string): string {
  return (
    `<form class="tc-controls">${controls(s)}</form>` +
    `<div class="tc-plot" data-part="chart">${chart(s, W, idp)}</div>` +
    `<ul class="tc-legend" data-part="legend">${legend(s)}</ul>` +
    `<div class="tc-readout" data-part="readout" aria-live="polite">${readout(s)}</div>`
  );
}

export function render(props: Props): string {
  const s = initialState(props);
  return (
    `<figure class="tc" data-preset="${esc(String(props.preset ?? "default"))}" data-seconds="${s.seconds}">` +
    `${body(s, instancePrefix("tcb"))}<figcaption>${esc(CAPTION)}</figcaption></figure>`
  );
}

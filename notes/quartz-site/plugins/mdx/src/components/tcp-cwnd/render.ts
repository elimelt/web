// Markup for the congestion window figure, a static figure computed at build
// time by the simulation in model.ts: the main setting (the cwnd trace over
// time with the BDP and drop thresholds, a strip of phases per algorithm, and
// a readout of throughput and loss events), then small panels of the same
// sender in the other regimes the text discusses: a short RTT, random loss
// with the Mathis prediction, and a retransmission timeout.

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

/**
 * The SVG path of a step series (value v held over [t, t + dt)), simplified
 * with the Ramer-Douglas-Peucker algorithm: a vertex is dropped when the
 * polyline without it stays within `eps` units of it. Thousands of rounds then
 * cost a few kilobytes without a visible change at the drawn size.
 */
export function stepPath(pts: { t: number; dt: number; v: number }[], x: (t: number) => number, y: (v: number) => number, eps = 0.35): string {
  const v: [number, number][] = pts.flatMap((p) => [
    [x(p.t), y(p.v)],
    [x(p.t + p.dt), y(p.v)],
  ] as [number, number][]);
  if (v.length < 3) return v.map(([a, b], i) => `${i ? "L" : "M"}${f1(a)},${f1(b)}`).join("");
  const keep = new Uint8Array(v.length);
  keep[0] = keep[v.length - 1] = 1;
  const stack: [number, number][] = [[0, v.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    const [ax, ay] = v[i];
    const [bx, by] = v[j];
    const len = Math.hypot(bx - ax, by - ay);
    let worst = -1;
    let at = -1;
    for (let k = i + 1; k < j; k++) {
      const [px, py] = v[k];
      const dist = len === 0 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
      if (dist > worst) {
        worst = dist;
        at = k;
      }
    }
    if (worst > eps) {
      keep[at] = 1;
      stack.push([i, at], [at, j]);
    }
  }
  const out: string[] = [];
  v.forEach(([a, b], k) => {
    if (keep[k]) out.push(`${out.length ? "L" : "M"}${f1(a)},${f1(b)}`);
  });
  return out.join("");
}

export const W = 600;
/** The main chart is drawn twice, and CSS shows this narrower one at phone width so its labels stay legible. */
export const W_NARROW = 400;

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
  // labels go on top of the traces, so their halo keeps them legible
  const labels: string[] = [];
  const thr = (v: number, label: string, cls: string): void => {
    if (v > yMax) return;
    out.push(`<line class="tc-thr ${cls}" x1="${L}" x2="${width - R}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`);
    labels.push(`<text class="tc-thr-label" x="${width - R - 2}" y="${f1(y(v) - 3)}" text-anchor="end">${label}</text>`);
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
    const d = stepPath(run.points.map((p) => ({ t: p.t, dt: p.dt, v: p.cwnd })), x, y);
    const ss: string[] = [];
    run.points.forEach((p) => {
      if (rs.length === 1 && Number.isFinite(p.ssthresh) && p.ssthresh <= yMax) {
        ss.push(`${ss.length ? "L" : "M"}${f1(x(p.t))},${f1(y(p.ssthresh))}L${f1(x(p.t + p.dt))},${f1(y(p.ssthresh))}`);
      }
    });
    if (ss.length) out.push(`<path class="tc-ssthresh tc-${algo}" clip-path="url(#${idp}-clip)" d="${ss.join("")}"/>`);
    out.push(`<path class="tc-line tc-${algo}" clip-path="url(#${idp}-clip)" d="${d}"/>`);
  }
  out.push(...labels);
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

// ---- small multiples -----------------------------------------------------------

/** The regimes drawn as small panels beside the main setting. */
export const PANELS: { key: string; state: State }[] = [
  { key: "short-rtt", state: { show: "both", rttMs: 10, lossRate: 0, ssthresh0: Infinity, timeout: false, seconds: 30, bufferBdp: 0.5 } },
  { key: "random-loss", state: { ...PRESETS["random-loss"] } },
  { key: "timeout", state: { ...PRESETS.timeout } },
];

export function panelTitle(s: State): string {
  const who = s.show === "both" ? "" : `${ALGO_NAME[s.show]}, `;
  const loss = s.lossRate > 0 ? `, ${lossText(s.lossRate)} random loss` : "";
  const to = s.timeout ? `, one window lost at ${timeoutAt(s)} s` : "";
  return `${who}${s.rttMs} ms RTT${loss}${to}`;
}

export const PW = 260;

/** A compact panel: the cwnd traces, the BDP and drop thresholds, RTO waits shaded, and for random
 * loss the window Mathis et al. predict for Reno. */
export function panel(s: State, idp: string): string {
  const rs = runs(s);
  const L = 34, R = 6, T = 8, plotH = 120, B = T + plotH, H = B + 30;
  const ref = rs[0].run;
  let yMax = ref.limit * 1.15;
  for (const { run } of rs) for (const p of run.points) yMax = Math.max(yMax, p.cwnd * 1.05);
  const x = (t: number): number => L + (Math.min(t, s.seconds) / s.seconds) * (PW - L - R);
  const y = (w: number): number => B - (w / yMax) * plotH;
  const out: string[] = [
    `<svg viewBox="0 0 ${PW} ${H}" class="tc-chart tc-small" role="img" aria-label="${esc(`cwnd over ${s.seconds} s for ${rs.map((r) => ALGO_NAME[r.algo]).join(" and ")} at ${s.rttMs} ms RTT`)}">`,
    `<defs><clipPath id="${idp}-clip"><rect x="${L}" y="${T - 2}" width="${PW - L - R}" height="${plotH + 2}"/></clipPath></defs>`,
  ];
  const step = niceStep(yMax) * 2;
  for (let v = 0; v <= yMax; v += step) {
    out.push(`<line class="tc-grid" x1="${L}" x2="${PW - R}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`);
    out.push(`<text class="tc-tick" x="${L - 4}" y="${f1(y(v) + 4)}" text-anchor="end">${v}</text>`);
  }
  for (const t of [0, s.seconds / 2, s.seconds]) {
    out.push(`<text class="tc-tick" x="${f1(x(t))}" y="${B + 14}" text-anchor="${t === 0 ? "start" : t === s.seconds ? "end" : "middle"}">${+t.toFixed(1)} s</text>`);
  }
  const thr = (v: number, cls: string): void => {
    if (v <= yMax) out.push(`<line class="tc-thr ${cls}" x1="${L}" x2="${PW - R}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`);
  };
  thr(ref.bdp, "tc-bdp");
  thr(ref.limit, "tc-limit");
  let label = "";
  if (s.lossRate > 0) {
    // Mathis: sqrt(3 / (2p)) packets per RTT
    const m = Math.sqrt(3 / (2 * s.lossRate));
    if (m <= yMax) {
      out.push(`<line class="tc-mathis" x1="${L}" x2="${PW - R}" y1="${f1(y(m))}" y2="${f1(y(m))}"/>`);
      label = `<text class="tc-thr-label" x="${PW - R - 2}" y="${f1(y(m) + 11)}" text-anchor="end">Mathis ${Math.round(m)}</text>`;
    }
  }
  for (const { run } of rs) {
    for (const e of run.events) {
      if (e.kind !== "timeout" || e.rto === undefined) continue;
      out.push(`<rect class="tc-rto" x="${f1(x(e.t))}" y="${T}" width="${f1(Math.max(1.5, x(e.t + e.rto) - x(e.t)))}" height="${plotH}"/>`);
    }
  }
  for (const { algo, run } of rs) {
    const d = stepPath(run.points.map((p) => ({ t: p.t, dt: p.dt, v: p.cwnd })), x, y);
    out.push(`<path class="tc-line tc-${algo}" clip-path="url(#${idp}-clip)" d="${d}"/>`);
  }
  // the label goes on top of the traces, so its halo keeps it legible
  out.push(label);
  out.push(`</svg>`);
  return out.join("");
}

/** Utilization of each algorithm in a panel, as one line. */
export function panelNote(s: State): string {
  const rs = runs(s);
  const parts = rs.map(({ algo, run }) => `${ALGO_NAME[algo]} <b>${(run.utilization * 100).toFixed(0)}%</b>`);
  const to = rs[0].run.events.find((e) => e.kind === "timeout");
  if (to?.rto !== undefined) parts.push(`RTO wait ${Math.round(to.rto * 1000)} ms`);
  return parts.join(" · ");
}

export const caption = (s: State): string =>
  `Simulation, one round trip per step: one sender alone on a 100 Mbit/s bottleneck with a drop-tail buffer of half a BDP. Large panel: ${panelTitle(s)}. In the small panels, a dashed blue line marks the window Mathis et al. predict for Reno under random loss, and a shaded band the wait for the retransmission timer after every packet of one window is lost. Dashed grey lines mark the BDP and the drop threshold; percentages are link utilization. Reno follows RFC 5681 and CUBIC follows RFC 9438 (C = 0.4, beta = 0.7). Each congestion event costs one window reduction and one round of recovery, as with SACK; HyStart, delayed ACKs and pacing are left out. The RTO comes from the RFC 6298 estimator with Linux's 200 ms floor. Checked against a separate packet-level simulator and the Mathis and RFC 9438 formulas.`;

export function body(s: State, idp: string, preset: string): string {
  const small = PANELS.filter((p) => p.key !== preset)
    .map((p, i) => `<div class="tc-panel"><p class="tc-ptitle">${esc(panelTitle(p.state))}<br/><span class="tc-pnote">${panelNote(p.state)}</span></p>${panel(p.state, `${idp}-p${i}`)}</div>`)
    .join("");
  return (
    `<p class="tc-ptitle tc-main-title">${esc(panelTitle(s))}</p>` +
    `<div class="tc-plot tc-wide">${chart(s, W, idp)}</div>` +
    `<div class="tc-plot tc-narrow">${chart(s, W_NARROW, `${idp}-n`)}</div>` +
    `<ul class="tc-legend">${legend(s)}</ul>` +
    `<div class="tc-readout">${readout(s)}</div>` +
    `<div class="tc-panels">${small}</div>`
  );
}

export function render(props: Props): string {
  const s = initialState(props);
  const preset = PRESETS[String(props.preset)] ? String(props.preset) : "default";
  return `<figure class="tc">${body(s, instancePrefix("tcb"), preset)}<figcaption>${esc(caption(s))}</figcaption></figure>`;
}

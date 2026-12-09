// Markup for the ARQ trace figure: Go-Back-N and Selective Repeat run on the
// same lossy link for 64 slots (time-sequence plots), and the long-run
// efficiency of both against the closed forms and the UDP measurements.

import { esc } from "../../shared/format";
import { closedForm, closedFormHolds, efficiency, simulate, type Params, type Proto, type Run } from "./model";
import { MEASURED, MEASURED_A, type Measured } from "./data";

export interface Props {
  w?: unknown;
  a?: unknown;
  p?: unknown;
  seed?: unknown;
}

export interface State {
  W: number;
  a: number;
  p: number;
  seed: number;
}

export const W = 600;
export const W_NARROW = 400;
/** Figures narrower than this many pixels redraw with the narrow coordinate system. */
export const NARROW_PX = 520;
export const HORIZON = 64;
export const P_STEPS = [0, 0.02, 0.05, 0.1, 0.15, 0.2, 0.3];
export const W_MAX = 32;
export const A_MAX = 8;
const LONG_HORIZON = 10000;
const LONG_SEEDS = [101, 102];
export const DEFAULT_SEED = 7;

const f1 = (v: number): string => v.toFixed(1);
export const pct = (v: number): string => `${Math.round(v * 100)}%`;
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Timer: three slots after the ACK of an intact frame is due, as in the UDP harness. */
export const timeoutFor = (a: number): number => 2 * a + 3;
const clampInt = (v: unknown, lo: number, hi: number, d: number): number => {
  const x = Math.round(Number(v));
  return Number.isFinite(x) && x >= lo && x <= hi ? x : d;
};

export function initialState(props: Props): State {
  const p = Number(props.p);
  return {
    W: clampInt(props.w, 1, W_MAX, 12),
    a: clampInt(props.a, 1, A_MAX, 4),
    p: P_STEPS.includes(p) ? p : 0.1,
    seed: clampInt(props.seed, 0, 0xffffffff, DEFAULT_SEED),
  };
}

const params = (s: State, proto: Proto): Params => ({ proto, W: s.W, a: s.a, p: s.p, seed: s.seed, timeout: timeoutFor(s.a) });
export const NAME: Record<Proto, string> = { gbn: "Go-Back-N", sr: "Selective Repeat" };

// ---- time-sequence plots ---------------------------------------------------

function stats(run: Run) {
  const sent = run.sends.length;
  const retx = run.sends.filter((x) => x.k > 0).length;
  const lost = run.sends.filter((x) => x.outcome === "lost").length;
  const wasted = run.sends.filter((x) => x.outcome === "discard" || x.outcome === "dup").length;
  return { sent, retx, lost, wasted, delivered: run.deliveredAt.length };
}

export function headText(proto: Proto, s: State, run: Run = simulate(params(s, proto), HORIZON)): string {
  const st = stats(run);
  const mode = s.W === 1 ? " (stop-and-wait)" : "";
  const waste = proto === "gbn" ? `; ${plural(st.wasted, "intact frame")} discarded` : "";
  return `${NAME[proto]}${mode}: ${st.delivered} delivered in ${HORIZON} slots; ${st.sent} sent, ${plural(st.retx, "repeat")}${waste}.`;
}

export function tracePlot(proto: Proto, s: State, width: number = W, run: Run = simulate(params(s, proto), HORIZON)): string {
  const narrow = width < 500;
  const L = narrow ? 38 : 44;
  const R = 8;
  const T = 8;
  const H = narrow ? 150 : 170;
  const B = H - 26;
  const x = (t: number): number => L + (t / HORIZON) * (width - L - R);
  const y = (q: number): number => B - (q / HORIZON) * (B - T);
  const r = narrow ? 2.6 : 2.8;
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="arqtr-plot" role="img" aria-label="${esc(`${NAME[proto]} time-sequence plot: frame number against slot for each transmission. ${headText(proto, s, run)}`)}">`,
  ];
  for (const q of [0, 16, 32, 48, 64]) {
    out.push(`<line class="arqtr-grid" x1="${L}" x2="${width - R}" y1="${f1(y(q))}" y2="${f1(y(q))}"/>`);
    out.push(`<text class="arqtr-tick" x="${L - 5}" y="${f1(y(q) + 3.5)}" text-anchor="end">${q}</text>`);
    out.push(`<text class="arqtr-tick" x="${f1(x(q))}" y="${B + 14}" text-anchor="middle">${q}</text>`);
  }
  out.push(`<text class="arqtr-axis" x="${f1(L + (width - L - R) / 2)}" y="${H - 1}" text-anchor="middle">slot (frame transmission times)</text>`);
  const my = f1((T + B) / 2);
  out.push(`<text class="arqtr-axis" x="10" y="${my}" transform="rotate(-90 10 ${my})" text-anchor="middle">frame number</text>`);
  // the sender's window [base, base + W) during each slot
  const top: string[] = [];
  const bot: string[] = [];
  run.baseAt.forEach((b, t) => {
    const hi = y(Math.min(HORIZON, b + s.W));
    const lo = y(Math.min(HORIZON, b));
    top.push(`${f1(x(t))},${f1(hi)} ${f1(x(t + 1))},${f1(hi)}`);
    bot.unshift(`${f1(x(t + 1))},${f1(lo)} ${f1(x(t))},${f1(lo)}`);
  });
  if (top.length) out.push(`<polygon class="arqtr-window" points="${top.join(" ")} ${bot.join(" ")}"/>`);
  // frames delivered in order, as a staircase
  let d = `M${f1(x(0))},${f1(y(0))}`;
  run.deliveredAt.forEach((t, i) => {
    d += `H${f1(x(Math.min(t, HORIZON)))}V${f1(y(i + 1))}`;
  });
  d += `H${f1(x(HORIZON))}`;
  out.push(`<path class="arqtr-delivered" d="${d}"/>`);
  for (const snd of run.sends) {
    const cx = x(snd.t + 0.5);
    const cy = y(snd.seq + 0.5);
    if (snd.outcome === "lost") {
      const k = r + 0.4;
      out.push(`<path class="arqtr-lost" d="M${f1(cx - k)},${f1(cy - k)}L${f1(cx + k)},${f1(cy + k)}M${f1(cx - k)},${f1(cy + k)}L${f1(cx + k)},${f1(cy - k)}"/>`);
    } else {
      const cls = snd.outcome === "new" ? "arqtr-new" : snd.outcome === "flight" ? "arqtr-flight" : "arqtr-discard";
      out.push(`<circle class="${cls}" cx="${f1(cx)}" cy="${f1(cy)}" r="${r}"/>`);
    }
  }
  out.push(`</svg>`);
  return out.join("");
}

export function panels(s: State, width: number = W): string {
  return (["gbn", "sr"] as Proto[])
    .map((proto) => {
      const run = simulate(params(s, proto), HORIZON);
      return (
        `<div class="arqtr-panel" data-part="${proto}"><p class="arqtr-head">${esc(headText(proto, s, run))}</p>` +
        tracePlot(proto, s, width, run) +
        `</div>`
      );
    })
    .join("");
}

export const TRACE_LEGEND =
  `<ul class="arqtr-legend">` +
  `<li><svg viewBox="0 0 12 12" class="arqtr-key"><circle class="arqtr-new" cx="6" cy="6" r="3"/></svg>accepted</li>` +
  `<li><svg viewBox="0 0 12 12" class="arqtr-key"><path class="arqtr-lost" d="M2.6,2.6L9.4,9.4M2.6,9.4L9.4,2.6"/></svg>lost</li>` +
  `<li><svg viewBox="0 0 12 12" class="arqtr-key"><circle class="arqtr-discard" cx="6" cy="6" r="3"/></svg>arrived intact, discarded</li>` +
  `<li><svg viewBox="0 0 12 12" class="arqtr-key"><circle class="arqtr-flight" cx="6" cy="6" r="3"/></svg>still in flight</li>` +
  `<li><svg viewBox="0 0 12 12" class="arqtr-key"><rect class="arqtr-window" x="1" y="1" width="10" height="10"/></svg>sender window</li>` +
  `<li><svg viewBox="0 0 12 12" class="arqtr-key"><path class="arqtr-delivered" d="M0,9H6V3H12"/></svg>delivered in order</li>` +
  `</ul>`;

// ---- long-run efficiency -------------------------------------------------

const cache = new Map<string, Record<Proto, number[]>>();

/** Simulated long-run efficiency at every loss step, averaged over two runs. */
export function longRun(s: State): Record<Proto, number[]> {
  const key = `${s.W}/${s.a}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const res = {} as Record<Proto, number[]>;
  for (const proto of ["gbn", "sr"] as Proto[]) {
    res[proto] = P_STEPS.map((p) => {
      let sum = 0;
      for (const seed of LONG_SEEDS) sum += efficiency({ proto, W: s.W, a: s.a, p, seed, timeout: timeoutFor(s.a) }, LONG_HORIZON);
      return sum / LONG_SEEDS.length;
    });
  }
  cache.set(key, res);
  return res;
}

export function measuredFor(s: State, proto: Proto): Measured | undefined {
  if (s.a !== MEASURED_A) return undefined;
  return MEASURED.find((m) => m.W === s.W && (m.W === 1 || m.proto === proto));
}

export function effChart(s: State, width: number = W): string {
  const narrow = width < 500;
  const L = narrow ? 36 : 42;
  const R = 10;
  const T = 10;
  const H = narrow ? 190 : 200;
  const B = H - 34;
  const PMAX = 0.3;
  const x = (p: number): number => L + (p / PMAX) * (width - L - R);
  const y = (e: number): number => B - e * (B - T);
  const lr = longRun(s);
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="arqtr-plot" role="img" aria-label="${esc(`Long-run efficiency against frame loss probability for W = ${s.W} and a = ${s.a}: closed forms as lines${closedFormHolds("sr", s.W, s.a, timeoutFor(s.a)) ? "" : " (for Selective Repeat only an upper bound at this window, dashed)"}, simulation as dots, UDP measurements as diamonds where they exist.`)}">`,
  ];
  for (const e of [0, 0.25, 0.5, 0.75, 1]) {
    out.push(`<line class="arqtr-grid" x1="${L}" x2="${width - R}" y1="${f1(y(e))}" y2="${f1(y(e))}"/>`);
    out.push(`<text class="arqtr-tick" x="${L - 5}" y="${f1(y(e) + 3.5)}" text-anchor="end">${e * 100}%</text>`);
  }
  for (const p of [0, 0.1, 0.2, 0.3]) {
    out.push(`<text class="arqtr-tick" x="${f1(x(p))}" y="${B + 14}" text-anchor="middle">${p}</text>`);
  }
  out.push(`<text class="arqtr-axis" x="${f1(L + (width - L - R) / 2)}" y="${H - 4}" text-anchor="middle">loss probability per frame, p</text>`);
  out.push(`<line class="arqtr-now" x1="${f1(x(s.p))}" x2="${f1(x(s.p))}" y1="${T}" y2="${B}"/>`);
  for (const proto of ["sr", "gbn"] as Proto[]) {
    // Go-Back-N below W = K has no closed form in the text; Selective Repeat
    // below W = K + R gets its upper bound, dashed.
    const holds = closedFormHolds(proto, s.W, s.a, timeoutFor(s.a));
    if (!holds && proto === "gbn") continue;
    let d = "";
    for (let i = 0; i <= 60; i++) {
      const p = (PMAX * i) / 60;
      d += `${i ? "L" : "M"}${f1(x(p))},${f1(y(closedForm(proto, s.W, s.a, p, timeoutFor(s.a))))}`;
    }
    out.push(`<path class="arqtr-cf arqtr-${proto}${holds ? "" : " arqtr-bound"}" d="${d}"/>`);
  }
  for (const proto of ["sr", "gbn"] as Proto[]) {
    lr[proto].forEach((e, i) => {
      out.push(`<circle class="arqtr-sim arqtr-${proto}" cx="${f1(x(P_STEPS[i]))}" cy="${f1(y(e))}" r="3.4"/>`);
    });
    const m = measuredFor(s, proto);
    if (m) {
      for (const pt of m.points) {
        const cx = x(pt.p) + (proto === "gbn" ? -5 : 5);
        const cy = y(pt.mean);
        out.push(
          `<g class="arqtr-meas arqtr-${proto}"><line x1="${f1(cx)}" x2="${f1(cx)}" y1="${f1(y(pt.max))}" y2="${f1(y(pt.min))}"/>` +
            `<path d="M${f1(cx)},${f1(cy - 4)}L${f1(cx + 4)},${f1(cy)}L${f1(cx)},${f1(cy + 4)}L${f1(cx - 4)},${f1(cy)}Z"/></g>`,
        );
      }
    }
  }
  out.push(`</svg>`);
  return out.join("");
}

export const EFF_LEGEND =
  `<ul class="arqtr-legend">` +
  `<li><svg viewBox="0 0 16 12" class="arqtr-key arqtr-key-wide"><path class="arqtr-cf arqtr-gbn" d="M0,6H16"/></svg>Go-Back-N</li>` +
  `<li><svg viewBox="0 0 16 12" class="arqtr-key arqtr-key-wide"><path class="arqtr-cf arqtr-sr" d="M0,6H16"/></svg>Selective Repeat</li>` +
  `<li><svg viewBox="0 0 16 12" class="arqtr-key arqtr-key-wide"><path class="arqtr-cf arqtr-gbn" d="M0,6H8"/><path class="arqtr-cf arqtr-sr" d="M8,6H16"/></svg>closed form</li>` +
  `<li><svg viewBox="0 0 16 12" class="arqtr-key arqtr-key-wide"><path class="arqtr-cf arqtr-sr arqtr-bound" d="M0,6H16"/></svg>upper bound only</li>` +
  `<li><svg viewBox="0 0 12 12" class="arqtr-key"><circle class="arqtr-sim arqtr-ink" cx="6" cy="6" r="3.4"/></svg>simulated</li>` +
  `<li><svg viewBox="0 0 12 12" class="arqtr-key"><path class="arqtr-meas-key" d="M6,2L10,6L6,10L2,6Z"/></svg>measured over UDP</li>` +
  `</ul>`;

export function summary(s: State): string {
  const i = P_STEPS.indexOf(s.p);
  const lr = longRun(s);
  const row = (proto: Proto) => {
    const m = measuredFor(s, proto)?.points.find((pt) => pt.p === s.p);
    const cf = closedForm(proto, s.W, s.a, s.p, timeoutFor(s.a));
    const holds = closedFormHolds(proto, s.W, s.a, timeoutFor(s.a));
    const shown = holds ? pct(cf) : proto === "sr" ? `≤ ${pct(cf)}` : "–";
    return `<tr><th scope="row">${NAME[proto]}</th><td>${shown}</td><td>${pct(lr[proto][i])}</td><td>${m ? pct(m.mean) : "–"}</td></tr>`;
  };
  const R = 1 + 2 * s.a;
  const K = 1 + timeoutFor(s.a);
  const caveat =
    s.W === 1
      ? ""
      : s.W < K
        ? `Go-Back-N has no closed form below W = K; Selective Repeat's is only an upper bound (≤, dashed) below W = K + R = ${K + R}. `
        : s.W < K + R
          ? `Selective Repeat's closed form is only an upper bound (≤, dashed) below W = K + R = ${K + R}. `
          : "";
  const note = `Round trip R = ${R} slots, timer K = ${K} slots. ` + caveat + (measuredFor(s, "gbn") || measuredFor(s, "sr") ? "Measured: mean of 3 runs." : `Measured only for a = ${MEASURED_A}: W = 1 or 12, and W = 32 for Selective Repeat.`);
  return (
    `<table class="arqtr-table"><thead><tr><th scope="col">p = ${s.p}</th><th scope="col">closed form</th><th scope="col">simulated</th><th scope="col">measured</th></tr></thead>` +
    `<tbody>${row("gbn")}${row("sr")}</tbody></table><p class="arqtr-note">${esc(note)}</p>`
  );
}

// ---- controls ----------------------------------------------------------------

export const valueText = {
  W: (v: number) => (v === 1 ? "1 frame (stop-and-wait)" : `${v} frames`),
  a: (v: number) => `${v} slot${v === 1 ? "" : "s"}`,
  p: (v: number) => String(v),
};

export function controls(s: State): string {
  const slider = (name: "W" | "a" | "p", label: string, value: number, min: number, max: number, shown: string) =>
    `<label class="arqtr-slider"><span>${label} <output name="${name}-out">${shown}</output></span>` +
    `<input type="range" name="${name}" min="${min}" max="${max}" step="1" value="${value}" aria-valuetext="${esc(valueText[name](name === "p" ? s.p : value))}" disabled></label>`;
  return (
    `<div class="arqtr-sliders">` +
    slider("W", "Window W", s.W, 1, W_MAX, String(s.W)) +
    slider("a", "One-way delay a", s.a, 1, A_MAX, `${s.a} slot${s.a === 1 ? "" : "s"}`) +
    slider("p", "Loss p", P_STEPS.indexOf(s.p), 0, P_STEPS.length - 1, String(s.p)) +
    `</div><div class="arqtr-buttons"><button type="button" name="reseed" disabled>Other loss pattern</button></div>`
  );
}

export const CAPTION =
  "Simulation of the slot model in the text, run in the page. Top: both protocols on the same channel (each transmission of a frame meets the same loss draw in both), with the timer three slots after the ACK is due. Slope 1 is the link rate. Bottom: long-run efficiency, delivered frames per slot; dots are two 10,000-slot simulated runs, diamonds the UDP measurements (range over 3 runs).";

export function body(s: State, width: number = W): string {
  return (
    `<form class="arqtr-controls" autocomplete="off">${controls(s)}</form>` +
    `<div data-part="panels">${panels(s, width)}</div>` +
    TRACE_LEGEND +
    `<div class="arqtr-panel" data-part="eff">${effChart(s, width)}</div>` +
    EFF_LEGEND +
    `<div class="arqtr-summary" data-part="summary" aria-live="polite">${summary(s)}</div>`
  );
}

export function render(props: Props): string {
  const s = initialState(props);
  return `<figure class="arqtr" data-w="${s.W}" data-a="${s.a}" data-p="${s.p}" data-seed="${s.seed}">${body(s)}<figcaption>${esc(CAPTION)}</figcaption></figure>`;
}

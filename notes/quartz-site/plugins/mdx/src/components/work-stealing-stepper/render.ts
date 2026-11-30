// Markup for the work-stealing stepper: a timeline with one row per worker and
// one column per tick (work, successful steal, failed attempt), the workers'
// deques at the chosen tick, and the run's totals checked against the
// accounting identity P T_P = T1 + attempts. The build renders the finished
// run; client.ts reruns the simulation and moves the tick.

import { esc, num } from "../../shared/format";
import { dagSize, simulate, type Cell, type Run } from "./model";

export interface Props {
  n?: number;
  workers?: number;
  seed?: number;
  tick?: number;
  caption?: string;
}

export interface State {
  n: number;
  P: number;
  seed: number;
  /** The tick shown in the deque panel; -1 means the tick when the deques hold the most tasks. */
  tick: number;
}

export const LIMITS = { n: [2, 10], P: [1, 8] } as const;

const clamp = (x: unknown, lo: number, hi: number, dflt: number) =>
  typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : dflt;

export function stateFrom(props: Props): State {
  return {
    n: clamp(props.n, LIMITS.n[0], LIMITS.n[1], 6),
    P: clamp(props.workers, LIMITS.P[0], LIMITS.P[1], 3),
    seed: clamp(props.seed, 1, 999, 1),
    tick: clamp(props.tick, -1, 100000, -1),
  };
}

/** The tick to show first: the earliest tick after which the deques hold the most tasks. */
export function initialTick(run: Run): number {
  let best = run.T;
  let most = -1;
  run.ticks.forEach((tk, i) => {
    const held = tk.deques.reduce((a, q) => a + q.length, 0);
    if (held > most) {
      most = held;
      best = i + 1;
    }
  });
  return best;
}

export const runFor = (s: State): Run => simulate(s.n, s.P, s.seed);

const KIND_CLASS: Record<Cell["kind"], string> = { work: "wss-w", stole: "wss-s", miss: "wss-m" };

/** The timeline: one SVG row per worker; runs of equal cells merged into one rect. */
export function timelineHtml(run: Run, tick: number): string {
  const W = 1000;
  const rowH = 14;
  const gap = 4;
  const H = run.P * (rowH + gap) - gap;
  const x = (t: number) => ((t / run.T) * W).toFixed(2);
  const rects: string[] = [];
  for (let w = 0; w < run.P; w++) {
    const y = w * (rowH + gap);
    let start = 0;
    for (let t = 1; t <= run.T; t++) {
      const k = run.ticks[t - 1].cells[w].kind;
      const nextK = t < run.T ? run.ticks[t].cells[w].kind : null;
      if (nextK !== k) {
        rects.push(`<rect class="${KIND_CLASS[k]}" x="${x(start)}" y="${y}" width="${(((t - start) / run.T) * W).toFixed(2)}" height="${rowH}"/>`);
        start = t;
      }
    }
  }
  const cx = tick <= 0 ? 0 : ((tick - 0.5) / run.T) * W;
  const names = Array.from({ length: run.P }, (_, w) => `<span>W${w}</span>`).join("");
  return `<div class="wss-tl"><div class="wss-names" aria-hidden="true">${names}</div><svg class="wss-timeline" data-part="timeline" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px" role="img" aria-label="Timeline of ${run.P} workers over ${run.T} ticks">${rects.join("")}<line class="wss-cursor" data-part="cursor" x1="${cx.toFixed(2)}" x2="${cx.toFixed(2)}" y1="0" y2="${H}"/></svg><span></span><div class="wss-axis" aria-hidden="true"><span>tick 0</span><span>tick ${run.T}</span></div></div>`;
}

function actionText(c: Cell | undefined): string {
  if (!c) return "";
  if (c.kind === "work") return `ran ${c.label}`;
  if (c.kind === "stole") return `stole fib(${c.k}) from W${c.victim}`;
  return c.victim < 0 ? "idle" : `tried W${c.victim}: empty`;
}

/** The deques after tick t (t = 0 is the start: W0 holds fib(n), every deque empty). */
export function snapshotHtml(run: Run, t: number): string {
  const rows: string[] = [];
  for (let w = 0; w < run.P; w++) {
    const c = t > 0 ? run.ticks[t - 1].cells[w] : undefined;
    const dq = t > 0 ? run.ticks[t - 1].deques[w] : [];
    const act = t > 0 ? actionText(c) : w === 0 ? `starts with fib(${run.n})` : "idle";
    const cls = c ? KIND_CLASS[c.kind] : "wss-m";
    const boxes = dq.length
      ? dq.map((k, i) => `<span class="wss-task${i === 0 ? " wss-top" : ""}">fib(${k})</span>`).join("")
      : `<span class="wss-empty">empty</span>`;
    rows.push(
      `<div class="wss-row"><span class="wss-name"><span class="wss-dot ${cls}"></span>W${w}</span><span class="wss-act">${esc(act)}</span><span class="wss-deque">${boxes}</span></div>`,
    );
  }
  return rows.join("");
}

export function statsHtml(run: Run): string {
  const { T1, Tinf } = dagSize(run.n);
  const lb = Math.max(T1 / run.P, Tinf);
  const lbText = Number.isInteger(lb) ? String(lb) : num(lb, 2).replace(/0$/, "");
  return `<p class="wss-stats">Finished in <strong>T<sub>P</sub> = ${run.T}</strong> ticks; the lower bound max(T<sub>1</sub>/P, T<sub>∞</sub>) is ${lbText} (T<sub>1</sub> = ${T1}, T<sub>∞</sub> = ${Tinf}), and the speedup is ${num(T1 / run.T, 2)}. Steal attempts A = ${run.attempts}, of which ${run.steals} succeeded. Every worker-tick is work or an attempt: P·T<sub>P</sub> = ${run.P * run.T} = T<sub>1</sub> + A = ${T1} + ${run.attempts}. A/(P·T<sub>∞</sub>) = ${num(run.attempts / (run.P * Tinf), 2)}.</p>`;
}

function slider(name: string, label: string, value: number, lo: number, hi: number, interactive: boolean): string {
  return `<label class="wss-slider"><span>${label} <output name="${name}">${value}</output></span><input type="range" name="${name}" min="${lo}" max="${hi}" step="1" value="${value}"${interactive ? "" : " disabled"}></label>`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const run = runFor(s);
  const t = s.tick < 0 ? initialTick(run) : Math.min(s.tick, run.T);
  return `<figure class="wss" data-state="${esc(JSON.stringify(s))}">
<div class="wss-controls">${slider("P", "Workers P", s.P, LIMITS.P[0], LIMITS.P[1], false)}${slider("n", "fib(n), n =", s.n, LIMITS.n[0], LIMITS.n[1], false)}<button type="button" name="seed" disabled>New random victims</button></div>
<div class="wss-legend" aria-hidden="true"><span class="wss-key wss-w"></span>work <span class="wss-key wss-s"></span>successful steal <span class="wss-key wss-m"></span>failed steal attempt</div>
<div class="wss-chart" data-part="chart">${timelineHtml(run, t)}</div>
<div class="wss-step">${slider("tick", "Tick", t, 0, run.T, false)}<span class="wss-buttons"><button type="button" name="back" disabled aria-label="Previous tick">◀</button><button type="button" name="play" disabled>Play</button><button type="button" name="fwd" disabled aria-label="Next tick">▶</button></span></div>
<div class="wss-head"><span>worker</span><span>this tick</span><span>deque after it: top (thieves) … bottom (owner)</span></div>
<div class="wss-snap" data-part="snap">${snapshotHtml(run, t)}</div>
<div data-part="stats">${statsHtml(run)}</div>
<figcaption>${props.caption ? esc(props.caption) : "Simulation: unit-time nodes, child stealing, victims drawn uniformly at random. Same model as ws_sim.py."}</figcaption>
</figure>`;
}

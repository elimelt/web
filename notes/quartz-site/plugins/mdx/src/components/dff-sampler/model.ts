// The D flip-flop sampler's model: a positive edge-triggered D flip-flop
// driven by a waveform the reader draws on a grid of time cells. At each
// rising clock edge the flip-flop takes D if D held still from t_setup before
// the edge to t_hold after it; otherwise its output is unknown (X) until the
// next clean edge. Q changes t_clk-to-Q after an edge and at no other time.
//
// Times are in cells; a cell lasts `step` ns. D[i] is D's value during cell i,
// so D changes only at cell boundaries. A change at boundary b violates the
// edge at boundary e when e - setup < b < e + hold (the bounds themselves are
// allowed, as in t_hold <= t_input <= t_period - t_setup).

export interface Config {
  cells: number;
  /** ns per cell */
  step: number;
  /** Rising clock edges, as cell boundaries. */
  edges: number[];
  /** All three in cells. */
  setup: number;
  hold: number;
  clkToQ: number;
  /** Q before the first edge. */
  q0: 0 | 1;
}

/** The worked example's flip-flop (t_setup 1 ns, t_hold 0.5 ns, t_clk-to-Q 1 ns) at its 8 ns minimum period. */
export const FIGURE: Config = { cells: 46, step: 0.5, edges: [4, 20, 36], setup: 2, hold: 1, clkToQ: 2, q0: 0 };

export const PERIOD = 16;

export type Q = 0 | 1 | "X";

export interface EdgeResult {
  at: number;
  /** ns from the last change of D at or before the edge to the start of the setup window; Infinity if D never changed. */
  setupSlack: number;
  /** ns from the end of the hold window to the first change of D at or after the edge; Infinity if none. */
  holdSlack: number;
  ok: boolean;
  /** D at the edge (the value during the cell that starts at the edge's boundary minus one). */
  d: 0 | 1;
  /** What Q becomes t_clk-to-Q after the edge. */
  q: Q;
}

export interface Result {
  changes: number[];
  edges: EdgeResult[];
  /** Q during each cell. */
  q: Q[];
}

export function changes(d: (0 | 1)[]): number[] {
  const out: number[] = [];
  for (let b = 1; b < d.length; b++) if (d[b] !== d[b - 1]) out.push(b);
  return out;
}

export function evaluate(d: (0 | 1)[], cfg: Config = FIGURE): Result {
  const ch = changes(d);
  const edges: EdgeResult[] = cfg.edges.map((e) => {
    const before = ch.filter((b) => b <= e);
    const after = ch.filter((b) => b >= e);
    const last = before.length ? before[before.length - 1] : -Infinity;
    const first = after.length ? after[0] : Infinity;
    const setupSlack = (e - cfg.setup - last) * cfg.step;
    const holdSlack = (first - (e + cfg.hold)) * cfg.step;
    const ok = setupSlack >= 0 && holdSlack >= 0;
    // D at the edge: the value just before the boundary (the value the setup window held)
    const dv = d[Math.max(0, e - 1)];
    return { at: e, setupSlack, holdSlack, ok, d: dv, q: ok ? dv : "X" };
  });
  const q: Q[] = [];
  let cur: Q = cfg.q0;
  for (let i = 0; i < cfg.cells; i++) {
    for (const er of edges) if (er.at + cfg.clkToQ === i) cur = er.q;
    q.push(cur);
  }
  return { changes: ch, edges, q };
}

/** The opening waveform: a clean capture, a glitch between windows, and a change inside a setup window. */
export function initialD(cfg: Config = FIGURE): (0 | 1)[] {
  const d: (0 | 1)[] = [];
  for (let i = 0; i < cfg.cells; i++) d.push(i >= 10 && i < 35 && !(i >= 13 && i < 15) ? 1 : 0);
  return d;
}

/** Parses a waveform written as a string of 0s and 1s; falls back to the opening waveform. */
export function parseD(s: unknown, cfg: Config = FIGURE): (0 | 1)[] {
  if (typeof s === "string" && /^[01]+$/.test(s) && s.length === cfg.cells) return [...s].map((c) => (c === "1" ? 1 : 0));
  return initialD(cfg);
}

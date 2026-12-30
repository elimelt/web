// A small dense two-phase simplex method, free of the DOM: minimize c·x
// subject to A x = b and x >= 0, with Bland's rule so it cannot cycle. The
// figures here solve programs with at most a few dozen rows.

export type LpStatus = "optimal" | "infeasible" | "unbounded";

export interface LpResult {
  status: LpStatus;
  x: number[];
  value: number;
}

export function simplex(A: number[][], b: number[], c: number[], eps = 1e-9): LpResult {
  const m = A.length;
  const n = c.length;
  const W = n + m + 1;
  const T = A.map((row, i) => {
    const s = b[i] < 0 ? -1 : 1;
    const r = new Array<number>(W).fill(0);
    for (let j = 0; j < n; j++) r[j] = s * row[j];
    r[n + i] = 1;
    r[W - 1] = s * b[i];
    return r;
  });
  const basis = Array.from({ length: m }, (_, i) => n + i);

  const pivot = (r: number, e: number) => {
    const p = T[r][e];
    for (let j = 0; j < W; j++) T[r][j] /= p;
    for (let i = 0; i < m; i++) {
      if (i === r) continue;
      const f = T[i][e];
      if (f === 0) continue;
      for (let j = 0; j < W; j++) T[i][j] -= f * T[r][j];
    }
    basis[r] = e;
  };

  const run = (cost: number[], cols: number): LpStatus => {
    for (let iter = 0; iter < 20000; iter++) {
      let enter = -1;
      for (let j = 0; j < cols; j++) {
        if (basis.includes(j)) continue;
        let d = cost[j];
        for (let i = 0; i < m; i++) d -= cost[basis[i]] * T[i][j];
        if (d < -eps) {
          enter = j;
          break;
        }
      }
      if (enter < 0) return "optimal";
      let leave = -1;
      let best = Infinity;
      for (let i = 0; i < m; i++) {
        const a = T[i][enter];
        if (a <= eps) continue;
        const ratio = T[i][W - 1] / a;
        if (ratio < best - eps || (Math.abs(ratio - best) <= eps && basis[i] < basis[leave])) {
          best = ratio;
          leave = i;
        }
      }
      if (leave < 0) return "unbounded";
      pivot(leave, enter);
    }
    return "optimal";
  };

  // Phase one: minimize the sum of the artificial variables.
  const phase1 = new Array<number>(n + m).fill(0).map((_, j) => (j >= n ? 1 : 0));
  run(phase1, n + m);
  let infeas = 0;
  for (let i = 0; i < m; i++) if (basis[i] >= n) infeas += T[i][W - 1];
  if (infeas > 1e-7) return { status: "infeasible", x: [], value: NaN };
  // Drive any artificial left in the basis (at zero) out of it.
  for (let i = 0; i < m; i++) {
    if (basis[i] < n) continue;
    for (let j = 0; j < n; j++) {
      if (Math.abs(T[i][j]) > eps && !basis.includes(j)) {
        pivot(i, j);
        break;
      }
    }
  }
  // Phase two, with the artificial columns barred from entering.
  const cost = [...c, ...new Array<number>(m).fill(0)];
  const status = run(cost, n);
  const x = new Array<number>(n).fill(0);
  for (let i = 0; i < m; i++) if (basis[i] < n) x[basis[i]] = T[i][W - 1];
  return { status, x, value: c.reduce((s, cj, j) => s + cj * x[j], 0) };
}

/**
 * Is there z (free) with G z >= h? Written as G(u - v) - s = h with u, v, s
 * >= 0. With l1 set, the first l1 entries of z are minimized in absolute
 * value, which picks a well-placed solution instead of an arbitrary vertex.
 */
export function feasible(G: number[][], h: number[], l1 = 0): { ok: boolean; z: number[] } {
  const m = G.length;
  const d = G[0]?.length ?? 0;
  const A = G.map((row, i) => {
    const r = new Array<number>(2 * d + m).fill(0);
    for (let j = 0; j < d; j++) {
      r[j] = row[j];
      r[d + j] = -row[j];
    }
    r[2 * d + i] = -1;
    return r;
  });
  const c = new Array<number>(2 * d + m).fill(0);
  for (let j = 0; j < l1; j++) c[j] = c[d + j] = 1;
  const res = simplex(A, h, c);
  if (res.status === "infeasible") return { ok: false, z: [] };
  return { ok: true, z: Array.from({ length: d }, (_, j) => res.x[j] - res.x[d + j]) };
}

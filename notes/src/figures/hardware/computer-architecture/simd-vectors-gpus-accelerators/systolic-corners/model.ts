// Which product each cell of an output-stationary M x N array works on, cycle
// by cycle, when products of inner dimension K follow directly behind one
// another. Operand k of product q meets in cell (i, j) in cycle qK + k + i + j.
// Checked against the grid of systolic_mac_cell in results/rtl.txt.

export interface Work {
  q: number;
  k: number;
}

export function work(i: number, j: number, t: number, K: number, products: number): Work | null {
  const z = t - i - j;
  return z >= 0 && z < K * products ? { q: Math.floor(z / K), k: z % K } : null;
}

export const cycles = (M: number, N: number, K: number, products: number) => M + N - 2 + K * products;

/** For each cycle, how many cells work on each product. */
export function busy(M: number, N: number, K: number, products: number): number[][] {
  return Array.from({ length: cycles(M, N, K, products) }, (_, t) => {
    const by = Array<number>(products).fill(0);
    for (let i = 0; i < M; i++)
      for (let j = 0; j < N; j++) {
        const w = work(i, j, t, K, products);
        if (w) by[w.q]++;
      }
    return by;
  });
}

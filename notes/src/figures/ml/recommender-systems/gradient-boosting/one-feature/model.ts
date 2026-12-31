// Gradient boosting with trees of two leaves on one binned feature and log
// loss. Rows in one bin share a score, so the counts per bin are enough.

export interface Bins {
  /** Rows in each bin, and those with a 4 or 5. */
  n: number[];
  liked: number[];
}
export interface Split {
  /** The last bin of the left leaf. */
  cut: number;
  gain: number;
  /** Leaf values -G / H, before the learning rate. */
  left: number;
  right: number;
}
export interface Fit {
  scores: number[];
  /** Label minus prediction, added up in each bin: the negative gradient. */
  errors: number[];
  /** Mean log loss per row. */
  loss: number;
  /** What the next tree would be. */
  next: Split;
}

export const sigmoid = (s: number): number => 1 / (1 + Math.exp(-s));
export const sum = (a: number[]): number => a.reduce((t, x) => t + x, 0);

export function split(g: number[], h: number[]): Split {
  const [G, H] = [sum(g), sum(h)];
  let best: Split = { cut: 0, gain: 0, left: 0, right: 0 };
  let [a, b] = [0, 0];
  for (let i = 0; i < g.length - 1; i++) {
    a += g[i];
    b += h[i];
    const gain = (a ** 2 / b + (G - a) ** 2 / (H - b) - G ** 2 / H) / 2;
    if (gain > best.gain) best = { cut: i, gain, left: -a / b, right: -(G - a) / (H - b) };
  }
  return best;
}

export function fit({ n, liked }: Bins, trees: number, rate: number): Fit {
  const start = Math.log(sum(liked) / (sum(n) - sum(liked)));
  let scores = n.map(() => start);
  for (let t = 0; ; t++) {
    const p = scores.map(sigmoid);
    const g = p.map((q, i) => n[i] * q - liked[i]);
    const next = split(g, p.map((q, i) => n[i] * q * (1 - q)));
    if (t === trees) {
      const loss = -sum(p.map((q, i) => liked[i] * Math.log(q) + (n[i] - liked[i]) * Math.log(1 - q))) / sum(n);
      return { scores, errors: g.map((x) => -x), loss, next };
    }
    scores = scores.map((s, i) => s + rate * (i <= next.cut ? next.left : next.right));
  }
}

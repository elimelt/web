// The LoRA rank figure's arithmetic, free of the DOM. The data are recorded:
// test accuracies per seed from lora_mlp.py and the singular values of each
// seed's full fine-tuning update. Everything shown is computed from them here:
// seed means and ranges, the share of the update's squared Frobenius norm in
// its top r singular directions, and the trainable-parameter counts.

export interface Layer {
  name: string;
  shape: [number, number]; // [fan_in, fan_out]
}

export interface Data {
  ranks: number[];
  layers: Layer[];
  params: { head: number; lora: number[]; full: number };
  acc: { head: number[]; full: number[]; lora: number[][]; trunc: number[][] };
  sv: number[][][]; // [layer][seed][i], descending
}

export interface Spread {
  mean: number;
  min: number;
  max: number;
}

export function spread(xs: number[]): Spread {
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const x of xs) {
    sum += x;
    if (x < min) min = x;
    if (x > max) max = x;
  }
  return { mean: sum / xs.length, min, max };
}

/** Share of ||dW||_F^2 in the top r singular directions (Eckart-Young). */
export function energy(sv: number[], r: number): number {
  let top = 0;
  let all = 0;
  for (let i = 0; i < sv.length; i++) {
    const s2 = sv[i] * sv[i];
    all += s2;
    if (i < r) top += s2;
  }
  return all > 0 ? top / all : 0;
}

/** Energy share over seeds for one layer. */
export function energySpread(d: Data, layer: number, r: number): Spread {
  return spread(d.sv[layer].map((s) => energy(s, r)));
}

/** Mean over seeds of sigma_i / sigma_1, for the first n singular values. */
export function meanSpectrum(d: Data, layer: number, n: number): number[] {
  const seeds = d.sv[layer];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const sv of seeds) s += sv[i] / sv[0];
    out.push(s / seeds.length);
  }
  return out;
}

/** Trainable parameters: a new head plus r(d+k) per adapted matrix. */
export function loraParams(d: Data, r: number): number {
  return d.params.head + d.layers.reduce((n, L) => n + r * (L.shape[0] + L.shape[1]), 0);
}

/** Effective rank of an update as the ratio ||dW||_F^2 / sigma_1^2 (stable rank). */
export function stableRank(sv: number[]): number {
  let all = 0;
  for (const s of sv) all += s * s;
  return all / (sv[0] * sv[0]);
}

/** The state shown for slider position k (an index into d.ranks). */
export function state(d: Data, layer: number, k: number) {
  const r = d.ranks[k];
  return {
    r,
    params: loraParams(d, r),
    full: d.params.full,
    lora: spread(d.acc.lora[k]),
    trunc: spread(d.acc.trunc[k]),
    head: spread(d.acc.head),
    fullAcc: spread(d.acc.full),
    energy: energySpread(d, layer, r),
  };
}

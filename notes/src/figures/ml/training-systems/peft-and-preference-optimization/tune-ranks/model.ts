// The rank experiment's recorded accuracies (../../../../../../content/.../lora-rank.json,
// written by summarize.py), as means and ranges over five seeds, in percent.

import data from "../../../../../../content/ml/training-systems/peft-and-preference-optimization-experiments/lora-rank.json" with { type: "json" };

export interface Spread {
  mean: number;
  min: number;
  max: number;
}

export const spread = (xs: number[]): Spread => ({ mean: (100 * xs.reduce((a, b) => a + b, 0)) / xs.length, min: 100 * Math.min(...xs), max: 100 * Math.max(...xs) });

export const rows = data.ranks.map((rank, i) => ({ rank, lora: spread(data.acc.lora[i]), cut: spread(data.acc.trunc[i]) }));
export const full = spread(data.acc.full);
export const head = spread(data.acc.head);

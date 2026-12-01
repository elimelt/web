// Water-filling (Boyd and Vandenberghe, Example 5.2): maximize
// sum_i log(alpha_i + x_i) subject to x >= 0 and sum_i x_i = budget. The KKT
// conditions give x_i = max(0, L - alpha_i) for a water level L = 1/nu, and
// multipliers lambda_i = nu - 1/alpha_i on the channels that stay dry. With
// the channels sorted by alpha, the k lowest are wet and L = (budget + their
// alphas) / k, for the first k at which the next channel stays dry.

export const DEFAULT_ALPHA = [0.3, 0.6, 1.1, 2.0];
export const DEFAULT_BUDGET = 1;
export const ALPHA_MIN = 0.05;
export const ALPHA_MAX = 2.2;
export const BUDGET_MIN = 0.1;
export const BUDGET_MAX = 2;

export interface Solution {
  level: number;
  nu: number;
  x: number[];
  lambda: number[];
  value: number;
}

export function waterfill(alpha: number[], budget: number): Solution {
  if (alpha.length === 0 || !alpha.every((a) => a > 0)) throw new Error("noise levels must be positive");
  if (!(budget > 0)) throw new Error("budget must be positive");
  const sorted = [...alpha].sort((a, b) => a - b);
  let level = sorted[0] + budget;
  let sum = 0;
  for (let k = 0; k < sorted.length; k++) {
    sum += sorted[k];
    level = (budget + sum) / (k + 1);
    if (k + 1 === sorted.length || level <= sorted[k + 1]) break;
  }
  const nu = 1 / level;
  const x = alpha.map((a) => Math.max(0, level - a));
  const lambda = alpha.map((a, i) => (x[i] > 0 ? 0 : Math.max(0, nu - 1 / a)));
  const value = alpha.reduce((s, a, i) => s + Math.log(a + x[i]), 0);
  return { level, nu, x, lambda, value };
}

export const clampAlpha = (a: number): number => Math.min(ALPHA_MAX, Math.max(ALPHA_MIN, Math.round(a * 100) / 100));

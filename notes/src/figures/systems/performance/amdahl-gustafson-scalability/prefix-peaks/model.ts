// The Universal Scalability Law fitted to the first 3 to 7 points of one
// published series. The fits come from scaling-experiments/fit_prefixes.py.

import data from "./fits.json" with { type: "json" };

export interface Fit {
  points: number;
  sigma: number;
  kappa: number;
  gamma: number;
  peak: number;
}

export const USERS: number[] = data.users;
export const RATE: number[] = data.rate;
export const FITS: Fit[] = data.fits;

export const rate = ({ sigma, kappa, gamma }: Fit, n: number): number => (gamma * n) / (1 + sigma * (n - 1) + kappa * n * (n - 1));

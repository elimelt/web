// Measured on the UDP test server (pool_bench.c): mean and p99 response time of
// each run, in units of the nominal 1 ms mean service time. Filled in from
// content/systems/scheduling/0-foundations/queueing-theory-experiments/results.json
// by summarize.py there (five seeds per load; bimodal is the 5%-at-10x service).

import type { Arm } from "./model";

export interface MeasuredLoad {
  rho: number;
  runs: Record<Arm, { mean: number; p99: number }[]>;
}

/** keyed by service key; every measurement used 4 servers */
export const MEASURED_SERVERS = 4;
export const MEASURED: Record<string, MeasuredLoad[]> = {
  exp: [
    { rho: 0.5, runs: { separate: [{ mean: 2.078, p99: 9.54 }, { mean: 2.074, p99: 8.88 }, { mean: 2.104, p99: 9.54 }, { mean: 2.077, p99: 8.87 }, { mean: 2.028, p99: 8.82 }], shared: [{ mean: 1.142, p99: 4.76 }, { mean: 1.169, p99: 4.91 }, { mean: 1.167, p99: 5.09 }, { mean: 1.187, p99: 5.13 }, { mean: 1.138, p99: 4.82 }], fast: [{ mean: 0.603, p99: 2.82 }, { mean: 0.599, p99: 2.71 }, { mean: 0.595, p99: 2.54 }, { mean: 0.611, p99: 2.69 }, { mean: 0.585, p99: 2.61 }] } },
    { rho: 0.7, runs: { separate: [{ mean: 3.502, p99: 16.00 }, { mean: 3.561, p99: 17.01 }, { mean: 3.669, p99: 18.38 }, { mean: 3.729, p99: 18.91 }, { mean: 3.345, p99: 14.30 }], shared: [{ mean: 1.442, p99: 5.56 }, { mean: 1.629, p99: 8.07 }, { mean: 1.470, p99: 5.73 }, { mean: 1.481, p99: 5.98 }, { mean: 1.424, p99: 5.52 }], fast: [{ mean: 1.060, p99: 5.31 }, { mean: 1.083, p99: 5.20 }, { mean: 1.147, p99: 7.06 }, { mean: 1.017, p99: 4.39 }, { mean: 0.996, p99: 4.38 }] } },
    { rho: 0.8, runs: { separate: [{ mean: 5.239, p99: 24.05 }, { mean: 5.379, p99: 24.79 }, { mean: 5.190, p99: 24.15 }, { mean: 5.283, p99: 23.70 }, { mean: 5.151, p99: 24.57 }], shared: [{ mean: 1.781, p99: 6.56 }, { mean: 1.924, p99: 8.12 }, { mean: 1.877, p99: 7.15 }, { mean: 1.882, p99: 7.03 }, { mean: 1.768, p99: 6.59 }], fast: [{ mean: 1.572, p99: 7.18 }, { mean: 1.634, p99: 8.32 }, { mean: 1.661, p99: 7.61 }, { mean: 1.581, p99: 6.76 }, { mean: 1.437, p99: 6.25 }] } },
    { rho: 0.9, runs: { separate: [{ mean: 9.907, p99: 48.46 }, { mean: 10.944, p99: 44.22 }, { mean: 12.082, p99: 54.92 }, { mean: 10.858, p99: 49.99 }, { mean: 9.642, p99: 37.95 }], shared: [{ mean: 3.109, p99: 12.74 }, { mean: 3.433, p99: 15.59 }, { mean: 3.451, p99: 14.56 }, { mean: 3.305, p99: 12.51 }, { mean: 2.938, p99: 11.47 }], fast: [{ mean: 4.020, p99: 16.49 }, { mean: 4.539, p99: 19.15 }, { mean: 4.518, p99: 19.80 }, { mean: 4.238, p99: 16.18 }, { mean: 3.584, p99: 14.49 }] } },
  ],
  bi5: [
    { rho: 0.7, runs: { separate: [{ mean: 6.741, p99: 37.22 }, { mean: 7.732, p99: 40.94 }, { mean: 7.285, p99: 37.59 }, { mean: 6.909, p99: 39.63 }, { mean: 7.426, p99: 38.58 }], shared: [{ mean: 1.807, p99: 11.45 }, { mean: 2.025, p99: 12.56 }, { mean: 1.921, p99: 12.13 }, { mean: 1.989, p99: 13.92 }, { mean: 2.002, p99: 12.97 }], fast: [{ mean: 1.906, p99: 9.89 }, { mean: 2.226, p99: 12.49 }, { mean: 2.023, p99: 11.09 }, { mean: 2.412, p99: 18.70 }, { mean: 2.109, p99: 12.42 }] } },
    { rho: 0.9, runs: { separate: [{ mean: 22.426, p99: 93.60 }, { mean: 26.357, p99: 98.96 }, { mean: 26.500, p99: 106.40 }, { mean: 25.498, p99: 150.89 }, { mean: 28.830, p99: 122.21 }], shared: [{ mean: 6.318, p99: 31.39 }, { mean: 7.413, p99: 47.38 }, { mean: 6.521, p99: 26.23 }, { mean: 6.272, p99: 40.85 }, { mean: 9.427, p99: 74.42 }], fast: [{ mean: 8.850, p99: 40.18 }, { mean: 11.029, p99: 62.57 }, { mean: 10.840, p99: 39.41 }, { mean: 8.734, p99: 48.01 }, { mean: 11.929, p99: 69.90 }] } },
  ],
};


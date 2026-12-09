// Measured on the UDP test server (pool_bench.c): mean and p99 response time of
// each run, in units of the nominal 1 ms mean service time. Filled in from
// content/systems/scheduling/0-foundations/queueing-theory-experiments/results.json.

import type { Arm } from "./model";

export interface MeasuredLoad {
  rho: number;
  runs: Record<Arm, { mean: number; p99: number }[]>;
}

/** keyed by service key; every measurement used 4 servers */
export const MEASURED_SERVERS = 4;
export const MEASURED: Record<string, MeasuredLoad[]> = {};

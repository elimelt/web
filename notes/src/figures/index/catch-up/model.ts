// A server that needs 1 ms per request freezes for 100 ms at time 0. Requests
// arrive at even intervals, which leaves out the luck that the runs in
// systems/performance/latency-throughput-and-utilization show.

export const FREEZE = 100;
export const LOW = 50;
export const HIGH = 95;
export const START = 80;

/** ms from the start of the freeze until requests stop being late. `load` is the percentage of time the server is busy. */
export const recovery = (load: number): number => FREEZE / (1 - load / 100);

/** Requests that arrive before then: all of them are answered late. */
export const late = (load: number): number => Math.round((recovery(load) * load) / 100);

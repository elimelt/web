// AllReduce between two machines of four GPUs, joined by one network cable.
//
// A collective takes  start + (delays of the hops that must follow one
// another) + (bytes on the busiest link) / (that link's bandwidth).
//
// Delays are the per-step constants of NCCL's tuner for its Simple protocol
// (src/graph/tuning.cc, v2.28.9-1). Bandwidths, in one direction: 450 GB/s of
// NVLink per GPU (H100), 50 GB/s for the cable (400 Gb/s).

export const GPUS = 8;
export const PER = 4;
/** µs. */
export const START = 8.4;
const NV = 3.4;
const NV_TREE = 4.0;
const NET = 14;
/** Bytes per µs. */
const B_NV = 450e3;
const B_NET = 50e3;

export interface Time {
  /** µs spent on delays, whatever the size. */
  steps: number;
  /** µs spent moving bytes. */
  bytes: number;
}
export const total = (t: Time): number => t.steps + t.bytes;

/** GPUs 0 to 3 are in machine A, 4 to 7 in machine B. */
export const machine = (gpu: number): number => (gpu < PER ? 0 : 1);

/** What a launcher that deals ranks to the machines in turn makes of rank order. */
export const DEALT = [0, 4, 1, 5, 2, 6, 3, 7];
export const GROUPED = [0, 1, 3, 2, 6, 7, 5, 4];

export const isRing = (order: number[]): boolean => order.length === GPUS && new Set(order).size === GPUS && order.every((g) => g >= 0 && g < GPUS);

const hops = (order: number[]): boolean[] => order.map((g, i) => machine(g) !== machine(order[(i + 1) % order.length]));

/** Hops that share the cable in each direction: a closed ring returns as often as it leaves. */
export const sharing = (order: number[]): number => hops(order).filter(Boolean).length / 2;

/** Most crossings among 2(N-1) hops in a row, the way a piece of data and its sum travel. */
export function slowHops(order: number[]): number {
  const cross = hops(order);
  let most = 0;
  for (let s = 0; s < GPUS; s++) {
    let n = 0;
    for (let k = 0; k < 2 * (GPUS - 1); k++) n += +cross[(s + k) % GPUS];
    most = Math.max(most, n);
  }
  return most;
}

/** 2(N-1) steps; in each, every hop carries S/N. */
export function ring(order: number[], size: number): Time {
  const steps = 2 * (GPUS - 1);
  const slow = slowHops(order);
  const sent = (steps * size) / GPUS;
  return { steps: START + slow * NET + (steps - slow) * NV, bytes: Math.max((sharing(order) * sent) / B_NET, sent / B_NV) };
}

/** Binomial tree, grouped by machine: two steps inside and one across, then back. Whole buffer each time. */
export const tree = (size: number): Time => ({ steps: START + 2 * (2 * NV_TREE + NET), bytes: 2 * ((2 * size) / B_NV + size / B_NET) });

/**
 * By machine first: ReduceScatter inside (3 steps of S/4), the four quarters
 * AllReduced with the other machine side by side (2 steps, S/2 on the cable
 * each time), AllGather inside (3 steps of S/4).
 */
export const byMachine = (size: number): Time => ({
  steps: START + 2 * (PER - 1) * NV + 2 * NET,
  bytes: (2 * (PER - 1) * (size / PER)) / B_NV + size / B_NET,
});

export const SIZES = [
  { bytes: 500e6, label: "500 MB" },
  { bytes: 8e3, label: "8 KB" },
];

export function timeText(us: number): string {
  const f = (v: number) => (v >= 99.95 ? v.toFixed(0) : v.toFixed(1));
  return us >= 1e3 ? `${f(us / 1e3)} ms` : `${f(us)} µs`;
}

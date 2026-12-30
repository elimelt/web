// Which algorithm NCCL's tuner picks, by message size and number of GPUs. The
// times are its own estimates: tuning.cc of v2.28.9-1, compiled and asked.

import data from "./data.json" with { type: "json" };

export type Algo = "Ring" | "Tree" | "NVLS" | "NVLSTree";
export interface Estimate {
  algo: Algo;
  proto: string;
  /** µs of delays and µs of moving bytes. */
  steps: number;
  bytes: number;
}

export const SIZES: number[] = data.sizes;
export const GPUS: number[] = [...new Set(data.rows.map((r) => r.gpus))].sort((a, b) => a - b);

const viaSwitch = (algo: string): boolean => algo.startsWith("NVLS");

/** On several machines the tuner multiplies the Simple ring's delays by this, for all but tiny messages. */
export const PLATEAU = 1.4;

function split(row: (typeof data.rows)[number], s: number): Estimate {
  // The plateau applies from 64 bytes a GPU and channel; with 16 channels that is 1 KiB a GPU.
  const plateau = row.algo === "Ring" && row.proto === "Simple" && row.gpus > 8 && SIZES[s] >= 64 * 16 * row.gpus;
  const steps = row.lat * (plateau ? PLATEAU : 1);
  return { algo: row.algo as Algo, proto: row.proto, steps, bytes: row.us[s] - steps };
}

/** The best protocol of each algorithm that may run, fastest first. */
export function estimates(gpus: number, size: number, useSwitch: boolean): Estimate[] {
  const s = SIZES.indexOf(size);
  const best = new Map<string, Estimate>();
  for (const row of data.rows) {
    if (row.gpus !== gpus || (viaSwitch(row.algo) && !useSwitch)) continue;
    const e = split(row, s);
    const old = best.get(row.algo);
    if (!old || e.steps + e.bytes < old.steps + old.bytes) best.set(row.algo, e);
  }
  return [...best.values()].sort((a, b) => a.steps + a.bytes - b.steps - b.bytes);
}

export function sizeText(bytes: number): string {
  const e = Math.floor(Math.log2(bytes) / 10);
  return `${bytes / 2 ** (10 * e)} ${["B", "KiB", "MiB", "GiB"][e]}`;
}

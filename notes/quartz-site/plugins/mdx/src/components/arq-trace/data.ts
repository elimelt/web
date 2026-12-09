// UDP measurements (retransmission-experiments/results.jsonl, summarized by
// summarize.py): efficiency per loss probability, mean and range over 3 runs.

export interface Measured {
  proto: "gbn" | "sr";
  W: number;
  points: { p: number; mean: number; min: number; max: number }[];
}

export const MEASURED_A = 4;
export const MEASURED: Measured[] = [];

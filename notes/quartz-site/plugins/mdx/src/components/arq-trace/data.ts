// UDP measurements (retransmission-experiments/results.jsonl, summarized by
// summarize.py): efficiency per loss probability, mean and range over 3 runs.
// Generated; do not edit by hand.

export interface Measured {
  proto: "gbn" | "sr";
  W: number;
  points: { p: number; mean: number; min: number; max: number }[];
}

export const MEASURED_A = 4;
export const MEASURED: Measured[] = [
  { proto: "gbn", W: 1, points: [{p: 0.0, mean: 0.1087, min: 0.1084, max: 0.1088}, {p: 0.02, mean: 0.1046, min: 0.1022, max: 0.1078}, {p: 0.05, mean: 0.1002, min: 0.0965, max: 0.105}, {p: 0.1, mean: 0.0954, min: 0.0904, max: 0.1011}, {p: 0.2, mean: 0.0824, min: 0.0779, max: 0.0889}] },
  { proto: "gbn", W: 12, points: [{p: 0.0, mean: 0.9922, min: 0.9857, max: 0.9968}, {p: 0.02, mean: 0.7833, min: 0.7509, max: 0.8309}, {p: 0.05, mean: 0.5953, min: 0.5422, max: 0.6528}, {p: 0.1, mean: 0.4315, min: 0.4185, max: 0.4444}, {p: 0.2, mean: 0.2492, min: 0.2481, max: 0.2501}] },
  { proto: "sr", W: 12, points: [{p: 0.0, mean: 0.9957, min: 0.9949, max: 0.9962}, {p: 0.02, mean: 0.8445, min: 0.8171, max: 0.8818}, {p: 0.05, mean: 0.7278, min: 0.6948, max: 0.7743}, {p: 0.1, mean: 0.6306, min: 0.604, max: 0.6664}, {p: 0.2, mean: 0.498, min: 0.4926, max: 0.506}] },
  { proto: "sr", W: 32, points: [{p: 0.0, mean: 0.9935, min: 0.9892, max: 0.9965}, {p: 0.02, mean: 0.9731, min: 0.9689, max: 0.9805}, {p: 0.05, mean: 0.9352, min: 0.9271, max: 0.9492}, {p: 0.1, mean: 0.8763, min: 0.8596, max: 0.9017}, {p: 0.2, mean: 0.7716, min: 0.7681, max: 0.7736}] },
];

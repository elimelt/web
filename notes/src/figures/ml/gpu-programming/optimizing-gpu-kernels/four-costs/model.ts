// Four kernels, what each of four resources alone would need for them on an
// H100, and the changes a reader can try. The times come from four_costs.py in
// the note's experiment folder (data.json); the test works them out again.

import data from "./data.json" with { type: "json" };

export const COSTS = [
  { id: "hbm", label: "HBM traffic", short: "HBM traffic" },
  { id: "shared", label: "Shared-memory passes", short: "shared-memory passes" },
  { id: "issue", label: "Instructions", short: "instructions" },
  { id: "launch", label: "Launches", short: "launches" },
] as const;
export type CostId = (typeof COSTS)[number]["id"];
export type Times = Record<CostId, number>;

export interface Change {
  id: string;
  label: string;
  /** What the change did, in a sentence. */
  why: string;
}
export interface Case {
  id: string;
  label: string;
  what: string;
  /** Marks of the case's scale in µs, from 0; every change is drawn on it. */
  marks: number[];
  changes: Change[];
}

export const CASES: Case[] = [
  {
    id: "transpose",
    label: "Transpose",
    what: "8,192 × 8,192 floats, transposed one 32 × 32 tile at a time in shared memory",
    marks: [0, 100, 200, 300],
    changes: [
      { id: "big", label: "Use 64 × 64 tiles", why: "A column of the larger tile still lies in a single bank." },
      { id: "pad", label: "Add an empty 33rd column", why: "A column's 32 words now lie in 32 different banks." },
    ],
  },
  {
    id: "reduction",
    label: "Reduction",
    what: "4 million integers, Harris’s first loop, blocks of 128 threads",
    marks: [0, 10, 20, 30],
    changes: [
      { id: "index", label: "Change the index", why: "Harris’s change removes the remainder." },
      { id: "halve", label: "Add neighbouring words", why: "A third version of the loop by Harris makes fewer passes and has shorter steps." },
      { id: "sum32", label: "Let each thread first add 32", why: "The loop has 32 times fewer numbers left to combine." },
    ],
  },
  {
    id: "product",
    label: "Matrix product",
    what: "4,096 × 4,096 in BF16, one 16 × 16 tile of the result per block of threads",
    marks: [0, 2000, 4000, 6000],
    changes: [
      { id: "tensor", label: "Double the Tensor Cores", why: "The Tensor Cores already wait for memory most of the time." },
      { id: "tile", label: "Use 128 × 128 tiles", why: "Every number loaded is used 128 times instead of 16." },
    ],
  },
  {
    id: "residual",
    label: "Add, then norm",
    what: "two small kernels in a row, on 64 tokens of 4,096 BF16 numbers",
    marks: [0, 0.5, 1, 1.5, 2],
    changes: [
      { id: "graph", label: "Replay both as a CUDA graph", why: "The same two kernels, with a lower cost per launch." },
      { id: "join", label: "Join them", why: "One launch fewer, and the norm no longer reads the sum back." },
    ],
  },
];

const table = data as Record<string, Record<string, Times>>;

/** The times of a case with one change made, or as written ("as"). */
export function times(caseId: string, change = "as"): Times {
  const t = table[caseId]?.[change];
  if (!t) throw new Error(`no times for ${caseId}/${change}`);
  return t;
}

/** The resource that alone would take the longest. */
export const longest = (t: Times): CostId => COSTS.reduce<CostId>((a, c) => (t[c.id] > t[a] ? c.id : a), "hbm");

/** Length of a bar in percent of the case's scale. */
export const share = (us: number, { marks }: Case): number => (us / marks[marks.length - 1]) * 100;

export function time(us: number): string {
  const [v, unit] = us >= 999.5 ? [us / 1000, "ms"] : [us, "µs"];
  return `${v >= 100 ? Math.round(v) : v >= 10 ? Number(v.toFixed(1)) : Number(v.toPrecision(2))} ${unit}`;
}

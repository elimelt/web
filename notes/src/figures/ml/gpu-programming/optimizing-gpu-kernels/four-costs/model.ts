// Five kernels, what each of four resources alone would need for them on an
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
  changes: Change[];
}

export const CASES: Case[] = [
  {
    id: "transpose",
    label: "Transpose",
    what: "8,192 × 8,192 floats, turned one 32 × 32 tile at a time in shared memory",
    changes: [
      { id: "none", label: "Drop the tile", why: "No shared memory, no conflicts. But the writes are out of order again, and each moves 32 bytes to store 4." },
      { id: "big", label: "Use 64 × 64 tiles", why: "A column of the larger tile still lies in a single bank, and HBM traffic was already the least possible." },
      { id: "pad", label: "Add an empty 33rd column", why: "A column's 32 words now lie in 32 different banks, and one pass serves the whole warp." },
    ],
  },
  {
    id: "reduction",
    label: "Reduction",
    what: "4 million integers, Harris’s kernel 1, blocks of 128 threads sized at launch",
    changes: [
      { id: "index", label: "Change the index", why: "Harris’s edit. The remainder goes, and the passes stay." },
      { id: "halve", label: "Work on neighbouring words", why: "Kernel 3. Fewer passes and shorter steps, but every warp still issues all seven steps." },
      { id: "fixed", label: "Fix the block size in the code", why: "The compiler unrolls the loop, and each remainder becomes a bit mask." },
      { id: "sum32", label: "Let each thread first add 32", why: "The tree now combines 32 times fewer numbers. What is left is reading the input." },
    ],
  },
  {
    id: "product",
    label: "Matrix product",
    what: "4,096 × 4,096 in BF16 on the Tensor Cores, one 16 × 16 piece of the output per block",
    changes: [
      { id: "tensor", label: "Double the Tensor Cores", why: "They were already waiting for memory most of the time." },
      { id: "tile", label: "Use 128 × 128 pieces", why: "Every element loaded is used 128 times instead of 16. HBM still needs 4.7 times as long as the arithmetic." },
      { id: "share", label: "128 × 128, and share loads", why: "An ideal: 132 blocks work side by side in step, and what several need leaves HBM once." },
    ],
  },
  {
    id: "residual",
    label: "Add, then norm",
    what: "a residual add and an RMSNorm as two kernels, 64 tokens of 4,096 BF16 numbers",
    changes: [
      { id: "graph", label: "Replay both as a CUDA graph", why: "The same two kernels, launched more cheaply." },
      { id: "join", label: "Join them", why: "One launch less, and the norm no longer reads the sum back." },
      { id: "rows", label: "Keep two, run 4,096 tokens", why: "64 times the data for the same two launches." },
      { id: "rowsjoin", label: "Join them, run 4,096 tokens", why: "Now the read that joining saves, 10 µs, is worth more than the launch." },
    ],
  },
  {
    id: "decode",
    label: "Decode layer",
    what: "one Llama 2 7B layer as 11 kernels, writing one token after 1,024 others; times per token",
    changes: [
      { id: "fuse", label: "Join 11 kernels into 5", why: "Six launches fewer. The weights still have to be read." },
      { id: "int8", label: "Store the weights in 8 bits", why: "Half the bytes for nearly everything the layer reads." },
      { id: "batch", label: "Run 16 requests together", why: "They share one reading of the weights and one set of launches." },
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

/** Place of a time on the one scale of all cases, 0.01 µs to 10 ms, in percent; 0 for nothing at all. */
export const LOW = -2;
export const HIGH = 4;
export const place = (us: number): number => (us <= 0 ? 0 : Math.min(100, Math.max(0, ((Math.log10(us) - LOW) / (HIGH - LOW)) * 100)));

export function time(us: number): string {
  if (us === 0) return "none";
  const [v, unit] = us >= 999.5 ? [us / 1000, "ms"] : [us, "µs"];
  return `${v >= 100 ? Math.round(v) : v >= 10 ? Number(v.toFixed(1)) : Number(v.toPrecision(2))} ${unit}`;
}

// The cost of one warp memory instruction, from the rules in the CUDA C++
// Programming Guide (2.3.4.1 and 2.3.4.2) and Best Practices Guide:
//
// - Global memory: a warp's accesses are serviced by as many 32-byte sectors
//   as are needed to cover the addresses its active lanes touch.
// - Shared memory (compute capability 5.x and later): 32 banks, successive
//   4-byte words in successive banks. Lanes reading the same word share it by
//   broadcast; a request needs as many conflict-free passes (wavefronts) as
//   the largest number of distinct words any one bank must deliver.
//
// A request is one 4-byte word index per lane, or null for an inactive lane.
// Nothing here touches the DOM, so the tests and render.ts run it in Node.

export const LANES = 32;
export const BANKS = 32;
export const WORD_BYTES = 4;
export const SECTOR_WORDS = 8; // 32-byte sector
export const SEGMENT_WORDS = 32; // 128-byte segment, one row of the figure

export type Request = (number | null)[];

export interface GlobalCost {
  active: number;
  sectors: number;
  segments: number;
  ideal: number; // sectors if the requested bytes were contiguous and aligned
  efficiency: number; // requested bytes / transferred bytes
  sectorSet: Set<number>;
}

export interface SharedCost {
  active: number;
  perBank: number[]; // distinct words each bank must deliver
  wavefronts: number;
  conflictBanks: number; // banks holding more than one distinct word
}

const activeWords = (req: Request): number[] => req.filter((w): w is number => w !== null);

export function globalCost(req: Request): GlobalCost {
  const words = activeWords(req);
  const sectorSet = new Set(words.map((w) => Math.floor(w / SECTOR_WORDS)));
  const segments = new Set(words.map((w) => Math.floor(w / SEGMENT_WORDS))).size;
  const ideal = Math.ceil((words.length * WORD_BYTES) / 32);
  const sectors = sectorSet.size;
  return {
    active: words.length,
    sectors,
    segments,
    ideal,
    efficiency: sectors ? (words.length * WORD_BYTES) / (sectors * 32) : 0,
    sectorSet,
  };
}

export function sharedCost(req: Request): SharedCost {
  const words = activeWords(req);
  const perBank = new Array<number>(BANKS).fill(0);
  for (const w of new Set(words)) perBank[w % BANKS] += 1;
  return {
    active: words.length,
    perBank,
    wavefronts: Math.max(0, ...perBank),
    conflictBanks: perBank.filter((n) => n > 1).length,
  };
}

// One warp of a[offset + stride * lane].
export function stridePattern(stride: number, offset: number): Request {
  return Array.from({ length: LANES }, (_, lane) => offset + stride * lane);
}

// The warp with threadIdx.y + j = 0 in the tiled transpose, on a
// tile[32][pitch] array: it writes row 0 (tile[ty + j][tx]) and then reads
// column 0 (tile[tx][ty + j]).
export type TileAccess = "row" | "col";
export function tilePattern(pitch: number, access: TileAccess): Request {
  return Array.from({ length: LANES }, (_, lane) => (access === "row" ? lane : lane * pitch));
}

// Warp 0's load of the first operand, sdata[a] in sdata[a] += sdata[b], at
// step `step` (1-based) of Harris's reduction kernels 1 to 3, block size 128.
export const REDUCTION_BLOCK = 128;
export const REDUCTION_STEPS = 7;
export type Kernel = 1 | 2 | 3;

export interface ReductionStep {
  s: number;
  words: Request; // warp 0
  warpsIssuing: number; // of the block's 4 warps
  activeLanes: number; // in warp 0
}

export function reductionStep(kernel: Kernel, step: number): ReductionStep {
  const s = kernel === 3 ? (REDUCTION_BLOCK / 2) >> (step - 1) : 1 << (step - 1);
  const addr = (tid: number): number | null => {
    if (kernel === 1) return tid % (2 * s) === 0 ? tid : null;
    if (kernel === 2) return 2 * s * tid < REDUCTION_BLOCK ? 2 * s * tid : null;
    return tid < s ? tid : null;
  };
  const all = Array.from({ length: REDUCTION_BLOCK }, (_, tid) => addr(tid));
  let warpsIssuing = 0;
  for (let w = 0; w < REDUCTION_BLOCK / LANES; w++) {
    if (all.slice(w * LANES, (w + 1) * LANES).some((x) => x !== null)) warpsIssuing += 1;
  }
  const words = all.slice(0, LANES);
  return { s, words, warpsIssuing, activeLanes: words.filter((x) => x !== null).length };
}

// The figure's three presets: which memory space, how many 128-byte rows the
// grid shows, the floor of the bank-bar scale (0: no bars), and the starting
// controls. Both shared-memory presets scale their bars to max(barMax, tallest
// bar), so one word is the same height in each unless a bar exceeds 4.
export type PresetKey = "stride" | "tile" | "reduction";
export interface State {
  stride: number;
  offset: number;
  pitch: number;
  access: TileAccess;
  kernel: Kernel;
  step: number;
}
export const PRESETS: Record<PresetKey, { space: "global" | "shared"; rows: number; barMax: number; state: State }> = {
  stride: { space: "global", rows: 32, barMax: 0, state: { stride: 8, offset: 0, pitch: 33, access: "col", kernel: 2, step: 1 } },
  tile: { space: "shared", rows: 36, barMax: 4, state: { stride: 1, offset: 0, pitch: 32, access: "col", kernel: 2, step: 1 } },
  reduction: { space: "shared", rows: 4, barMax: 4, state: { stride: 1, offset: 0, pitch: 33, access: "col", kernel: 2, step: 1 } },
};
export const STRIDE_MAX = 32;
export const OFFSET_MAX = 31;
export const PITCH_MIN = 32;
export const PITCH_MAX = 36;

export function presetKey(value: string | undefined): PresetKey {
  return value === "tile" || value === "reduction" ? value : "stride";
}

export function request(key: PresetKey, st: State): Request {
  if (key === "stride") return stridePattern(st.stride, st.offset);
  if (key === "tile") return tilePattern(st.pitch, st.access);
  return reductionStep(st.kernel, st.step).words;
}

// What each word of the grid is, before the warp's accesses are drawn on it.
export type Ground = "idle" | "data" | "pad";
export function ground(key: PresetKey, st: State, word: number): Ground {
  if (key === "tile") {
    if (word >= LANES * st.pitch) return "idle";
    return word % st.pitch < LANES ? "data" : "pad";
  }
  if (key === "reduction") return word < REDUCTION_BLOCK ? "data" : "idle";
  return "idle";
}

// Two-pointer sliding-window runs, recorded one pointer move at a time. No
// DOM here: render.ts, client.ts and the tests all use the same frames.
//
// Three problems:
//   window-max      fixed size k: the maximum of every window, monotonic deque
//   longest-unique  variable size, longest: no character repeats in the window
//   min-cover       variable size, shortest: the window contains the multiset t
//
// The figure draws a window-max run as each index's lifetime in the deque,
// and a variable-size run as its path through the (r, l) grid of all
// windows, shaded by validWindow, a direct check of each window that shares
// no state with the two-pointer run.

export type Kind = "window-max" | "longest-unique" | "min-cover";

export interface Preset {
  id: Kind;
  name: string;
  /** The sequence: characters, or comma-separated integers for window-max. */
  seq: string;
  /** k for window-max, t for min-cover, unused for longest-unique. */
  param: string;
}

export const PRESETS: Preset[] = [
  { id: "window-max", name: "Maximum of every window of k", seq: "4, 2, 12, 3, 8, 5, 1, 9, 7, 6", param: "3" },
  { id: "longest-unique", name: "Longest substring without a repeated character", seq: "abcbdaacbe", param: "" },
  { id: "min-cover", name: "Shortest window containing every character of t", seq: "ADOBECODEBANC", param: "ABC" },
];

export const MAX_CHARS = 20;
export const MAX_NUMS = 12;
export const MAX_T = 6;

export interface Window {
  l: number;
  r: number;
}

export interface Frame {
  /** The window after this move is [l, r]; r < l means empty. */
  l: number;
  r: number;
  /** What moved: start (nothing yet), r (an element entered), l (an element left). */
  move: "start" | "r" | "l";
  /** The element that entered or left, or -1. */
  index: number;
  /** window-max: deque indices, front first. */
  deque: number[];
  /** window-max: indices popped from the back on this move, and whether the front expired. */
  popped: number[];
  expired: number;
  /** window-max: outputs so far, outputs[j] is the maximum of the window ending at j + k - 1. */
  outputs: number[];
  /** longest-unique and min-cover: count of each character in the window. */
  counts: Record<string, number>;
  /** min-cover: required characters of t still missing from the window (with multiplicity). */
  missing: number;
  /** Is the window valid after this move (no repeat / covers t / is full). */
  valid: boolean;
  /** Best window so far, and whether this move improved it. */
  best: Window | null;
  improved: boolean;
  /** Pointer moves so far. */
  movesL: number;
  movesR: number;
}

export interface Run {
  kind: Kind;
  /** Characters, or the integers for window-max. */
  items: (string | number)[];
  k: number;
  t: string;
  frames: Frame[];
  /** Element visits a brute force makes on this input (see bruteTouches). */
  brute: number;
}

export type Parsed = { ok: true; items: (string | number)[]; k: number; t: string } | { ok: false; error: string };

/** Validates the reader's input for a problem. */
export function parse(kind: Kind, seq: string, param: string): Parsed {
  if (kind === "window-max") {
    const parts = seq.split(/[\s,]+/).filter((p) => p.length > 0);
    if (parts.length === 0) return { ok: false, error: "Enter some integers, separated by commas." };
    if (parts.length > MAX_NUMS) return { ok: false, error: `Enter at most ${MAX_NUMS} integers.` };
    const items: number[] = [];
    for (const p of parts) {
      const v = p.replace("−", "-");
      if (!/^-?\d{1,2}$/.test(v)) return { ok: false, error: `“${p}” is not an integer from −99 to 99.` };
      items.push(Number(v));
    }
    const k = Number(param.trim());
    if (!/^\d+$/.test(param.trim()) || k < 1 || k > items.length) return { ok: false, error: `k must be a whole number from 1 to ${items.length}.` };
    return { ok: true, items, k, t: "" };
  }
  // Spaces are characters here; the cells show them as ␣.
  const items = [...seq];
  if (items.length === 0) return { ok: false, error: "Enter a string." };
  if (items.length > MAX_CHARS) return { ok: false, error: `Enter at most ${MAX_CHARS} characters.` };
  if (kind === "longest-unique") return { ok: true, items, k: 0, t: "" };
  const t = param;
  if (t.length === 0) return { ok: false, error: "Enter the characters t must contain." };
  if ([...t].length > MAX_T) return { ok: false, error: `t can have at most ${MAX_T} characters.` };
  return { ok: true, items, k: 0, t };
}

const tally = (t: string): Record<string, number> => {
  const need: Record<string, number> = {};
  for (const c of t) need[c] = (need[c] ?? 0) + 1;
  return need;
};

function base(): Omit<Frame, "l" | "r" | "move" | "index"> {
  return { deque: [], popped: [], expired: -1, outputs: [], counts: {}, missing: 0, valid: false, best: null, improved: false, movesL: 0, movesR: 0 };
}

function windowMax(A: number[], k: number): Frame[] {
  const frames: Frame[] = [{ ...base(), l: 0, r: -1, move: "start", index: -1 }];
  const dq: number[] = [];
  const outputs: number[] = [];
  let movesL = 0;
  for (let i = 0; i < A.length; i++) {
    const popped: number[] = [];
    while (dq.length && A[dq[dq.length - 1]] <= A[i]) popped.push(dq.pop()!);
    dq.push(i);
    let expired = -1;
    if (dq[0] === i - k) expired = dq.shift()!;
    const l = Math.max(0, i - k + 1);
    if (i >= k) movesL += 1;
    if (i >= k - 1) outputs.push(A[dq[0]]);
    frames.push({ ...base(), l, r: i, move: "r", index: i, deque: [...dq], popped, expired, outputs: [...outputs], valid: i >= k - 1, movesL, movesR: i + 1 });
  }
  return frames;
}

function longestUnique(s: string[]): Frame[] {
  const frames: Frame[] = [{ ...base(), l: 0, r: -1, move: "start", index: -1, valid: true }];
  const counts: Record<string, number> = {};
  let l = 0;
  let best: Window | null = null;
  let movesL = 0;
  const record = (r: number): boolean => {
    if (best === null || r - l + 1 > best.r - best.l + 1) {
      best = { l, r };
      return true;
    }
    return false;
  };
  for (let r = 0; r < s.length; r++) {
    counts[s[r]] = (counts[s[r]] ?? 0) + 1;
    let valid = counts[s[r]] === 1;
    let improved = valid && record(r);
    frames.push({ ...base(), l, r, move: "r", index: r, counts: { ...counts }, valid, best, improved, movesL, movesR: r + 1 });
    while (counts[s[r]] > 1) {
      const out = l;
      counts[s[l]] -= 1;
      if (counts[s[l]] === 0) delete counts[s[l]];
      l += 1;
      movesL += 1;
      valid = counts[s[r]] === 1;
      improved = valid && record(r);
      frames.push({ ...base(), l, r, move: "l", index: out, counts: { ...counts }, valid, best, improved, movesL, movesR: r + 1 });
    }
  }
  return frames;
}

function minCover(s: string[], t: string): Frame[] {
  const need = tally(t);
  let missing = [...t].length;
  const frames: Frame[] = [{ ...base(), l: 0, r: -1, move: "start", index: -1, missing }];
  const counts: Record<string, number> = {};
  let l = 0;
  let best: Window | null = null;
  let movesL = 0;
  const record = (r: number): boolean => {
    if (best === null || r - l + 1 < best.r - best.l + 1) {
      best = { l, r };
      return true;
    }
    return false;
  };
  for (let r = 0; r < s.length; r++) {
    const c = s[r];
    counts[c] = (counts[c] ?? 0) + 1;
    if (need[c] !== undefined && counts[c] <= need[c]) missing -= 1;
    let improved = missing === 0 && record(r);
    frames.push({ ...base(), l, r, move: "r", index: r, counts: { ...counts }, missing, valid: missing === 0, best, improved, movesL, movesR: r + 1 });
    while (missing === 0) {
      const d = s[l];
      counts[d] -= 1;
      if (counts[d] === 0) delete counts[d];
      if (need[d] !== undefined && (counts[d] ?? 0) < need[d]) missing += 1;
      const out = l;
      l += 1;
      movesL += 1;
      improved = missing === 0 && record(r);
      frames.push({ ...base(), l, r, move: "l", index: out, counts: { ...counts }, missing, valid: missing === 0, best, improved, movesL, movesR: r + 1 });
    }
  }
  return frames;
}

/**
 * The windows [l, r] whose last element the brute force reads, counted as in
 * the benchmark harness (sliding-window-experiments/algos.py):
 *   longest-unique  from each start, scan until the first repeat
 *   min-cover       from each start, extend until the window covers t
 * Each read is one element visit, so the list's length is the brute force's
 * cost. window-max has no such list here: it scans every window in full.
 */
export function bruteCells(kind: Kind, items: (string | number)[], t: string): Window[] {
  const n = items.length;
  const cells: Window[] = [];
  if (kind === "window-max") return cells;
  if (kind === "longest-unique") {
    for (let i = 0; i < n; i++) {
      const seen = new Set<string | number>();
      for (let j = i; j < n; j++) {
        cells.push({ l: i, r: j });
        if (seen.has(items[j])) break;
        seen.add(items[j]);
      }
    }
    return cells;
  }
  const need = tally(t);
  for (let i = 0; i < n; i++) {
    const have: Record<string, number> = {};
    let missing = [...t].length;
    let covered = false;
    for (let j = i; j < n; j++) {
      cells.push({ l: i, r: j });
      const c = items[j] as string;
      if (need[c] !== undefined) {
        have[c] = (have[c] ?? 0) + 1;
        if (have[c] <= need[c]) missing -= 1;
        if (missing === 0) {
          covered = true;
          break;
        }
      }
    }
    if (!covered) break;
  }
  return cells;
}

/** Element visits of the brute force: k (n - k + 1) for window-max, else one per brute cell. */
export function bruteTouches(kind: Kind, items: (string | number)[], k: number, t: string): number {
  if (kind === "window-max") return k * (items.length - k + 1);
  return bruteCells(kind, items, t).length;
}

/** Is [l, r] valid, checked from the window's contents alone: no repeated character, or every character of t with multiplicity. */
export function validWindow(kind: Kind, items: (string | number)[], t: string, l: number, r: number): boolean {
  if (r < l) return kind === "longest-unique";
  const counts: Record<string, number> = {};
  for (let i = l; i <= r; i++) counts[items[i] as string] = (counts[items[i] as string] ?? 0) + 1;
  if (kind === "longest-unique") return Object.values(counts).every((c) => c === 1);
  const need = tally(t);
  return Object.keys(need).every((c) => (counts[c] ?? 0) >= need[c]);
}

/** Index lifetimes in the deque of a window-max run: pushed at step `from`, last held at step `to`, and how it left. */
export interface Life {
  i: number;
  from: number;
  to: number;
  left: "back" | "front" | "stayed";
}

export function lifetimes(run: Run): Life[] {
  const n = run.items.length;
  const lives: Life[] = [];
  for (let i = 0; i < n; i++) lives.push({ i, from: i, to: n - 1, left: "stayed" });
  // frames[s] is the state after step r = s - 1.
  for (let s = 1; s < run.frames.length; s++) {
    const f = run.frames[s];
    for (const j of f.popped) Object.assign(lives[j], { to: f.r - 1, left: "back" });
    if (f.expired >= 0) Object.assign(lives[f.expired], { to: f.r - 1, left: "front" });
  }
  return lives;
}

export function run(kind: Kind, items: (string | number)[], k: number, t: string): Run {
  const frames =
    kind === "window-max" ? windowMax(items as number[], k) : kind === "longest-unique" ? longestUnique(items as string[]) : minCover(items as string[], t);
  return { kind, items, k, t, frames, brute: bruteTouches(kind, items, k, t) };
}

export function presetRun(id: string | undefined): { preset: Preset; run: Run } {
  const preset = PRESETS.find((p) => p.id === id) ?? PRESETS[0];
  const parsed = parse(preset.id, preset.seq, preset.param);
  if (!parsed.ok) throw new Error(parsed.error);
  return { preset, run: run(preset.id, parsed.items, parsed.k, parsed.t) };
}

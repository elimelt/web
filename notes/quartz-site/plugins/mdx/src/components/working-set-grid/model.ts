// Three memory policies on a reference string, in virtual time (one
// reference per tick, times 1..n):
//
// - Working set WS(T): after the reference at t, the resident set is
//   W(t, T), the pages referenced at times t - T + 1 .. t (Denning 1968).
//   A reference faults when its page is not in W(t - 1, T).
// - VMIN(T): after a reference to page x at time s, x stays resident until
//   its next reference u only if u - s <= T; otherwise it leaves at once
//   (Prieve and Fabry 1976). It faults on exactly the references WS(T)
//   faults on and holds a subset of W(t, T) at every t.
// - LRU(m): m frames; a fault evicts the least recently used page.
//
// Space-time is the sum over references of the resident set size, in
// page-references. No DOM access.

export const PAGES = "abcdef";
export const COLS = 20;

export interface Policy {
  /** resident[t][p]: page p resident after the reference at time t + 1. */
  resident: boolean[][];
  /** fault[t]: the reference at time t + 1 faulted. */
  fault: boolean[];
  faults: number;
  spaceTime: number;
  sizes: number[];
}

const finish = (resident: boolean[][], fault: boolean[]): Policy => {
  const sizes = resident.map((r) => r.filter(Boolean).length);
  return { resident, fault, faults: fault.filter(Boolean).length, spaceTime: sizes.reduce((a, b) => a + b, 0), sizes };
};

/** W(t, T) for 1-based t: the pages referenced in t - T + 1 .. t. */
export function workingSetAt(refs: number[], t: number, T: number): number[] {
  const set = new Set<number>();
  for (let s = Math.max(1, t - T + 1); s <= t; s++) set.add(refs[s - 1]);
  return [...set].sort((a, b) => a - b);
}

export function workingSet(refs: number[], T: number, pages = PAGES.length): Policy {
  const resident: boolean[][] = [];
  const fault: boolean[] = [];
  refs.forEach((x, i) => {
    const t = i + 1;
    const prev = workingSetAt(refs, t - 1, T);
    fault.push(!prev.includes(x));
    const now = new Array(pages).fill(false);
    for (const p of workingSetAt(refs, t, T)) now[p] = true;
    resident.push(now);
  });
  return finish(resident, fault);
}

export function vmin(refs: number[], T: number, pages = PAGES.length): Policy {
  const n = refs.length;
  const resident: boolean[][] = Array.from({ length: n }, () => new Array(pages).fill(false));
  const fault: boolean[] = new Array(n).fill(false);
  const last = new Array(pages).fill(-Infinity);
  refs.forEach((x, i) => {
    resident[i][x] = true;
    if (i - last[x] > T) fault[i] = true;
    // Keep x over the gap since its previous reference if that gap is short enough.
    else for (let s = last[x] + 1; s < i; s++) resident[s][x] = true;
    last[x] = i;
  });
  return finish(resident, fault);
}

export function lru(refs: number[], m: number, pages = PAGES.length): Policy {
  const frames: number[] = []; // most recent last
  const resident: boolean[][] = [];
  const fault: boolean[] = [];
  for (const x of refs) {
    const at = frames.indexOf(x);
    if (at >= 0) {
      frames.splice(at, 1);
      fault.push(false);
    } else {
      if (frames.length >= m) frames.shift();
      fault.push(true);
    }
    frames.push(x);
    const now = new Array(pages).fill(false);
    for (const p of frames) now[p] = true;
    resident.push(now);
  }
  return finish(resident, fault);
}

export const parseRefs = (s: string): number[] => [...s].map((c) => PAGES.indexOf(c)).filter((p) => p >= 0);
export const refsText = (refs: number[]): string => refs.map((p) => PAGES[p]).join("");

/** Denning's example from the note, followed by a second phase. */
export const DEFAULT_REFS = "abacbadedefedfefabab";

// Twenty-four page references of bzip2 and three frames. play() applies a
// replacement policy to them and records what happens at every reference.

/** References 310,787 to 310,810 of the recorded window (traces/bzip2.u16.gz), pages lettered in order of first use. */
export const REFS = "ABCBDADEDBDADEDBDADEDBDA";
export const FRAMES = 3;

export interface Mark { fault: boolean; victim: string | null }
export interface State {
  marks: Mark[];
  frames: string[];
  faults: number;
}

export type Choose = (frames: string[], at: number, order: { used: string[]; loaded: string[] }) => string;

/** Frames keep their places. */
export function play(choose: Choose, refs = REFS, size = FRAMES): State {
  const frames: string[] = [];
  const marks: Mark[] = [];
  let used: string[] = []; // least recently used first
  let loaded: string[] = []; // longest in memory first
  let faults = 0;
  for (let at = 0; at < refs.length; at++) {
    const page = refs[at];
    const hit = frames.includes(page);
    let victim: string | null = null;
    if (!hit) {
      if (frames.length === size) {
        victim = choose(frames, at, { used, loaded });
        frames[frames.indexOf(victim)] = page;
        used = used.filter((p) => p !== victim);
        loaded = loaded.filter((p) => p !== victim);
      } else frames.push(page);
      faults++;
      loaded.push(page);
    }
    used = [...used.filter((p) => p !== page), page];
    marks.push({ fault: !hit, victim });
  }
  return { marks, frames, faults };
}

export const lru: Choose = (_, __, { used }) => used[0];
export const fifo: Choose = (_, __, { loaded }) => loaded[0];
export const opt = (refs = REFS): Choose => (frames, at) => {
  const next = (p: string) => (refs.indexOf(p, at) + 1 || Infinity);
  return frames.reduce((a, b) => (next(b) > next(a) ? b : a));
};

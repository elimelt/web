// Who holds an event named Ready, and for how long. Its two ends are read off
// the spans as two maxima: the name lasts as long as the last handle, the
// memory as long as the last holder of any kind. The test compares this with
// objects.c, which counts up and down instead.

export type Who = "A" | "K" | "B";
export const WHO: Who[] = ["A", "K", "B"];

/** First and last step of a holder, 0 to LAST; a span that ends at LAST is still open. */
export type Span = [from: number, to: number];
export const LAST = 20;
export const WIDTH = 60;
const SHIFT: Record<Who, number> = { A: 0, B: 1, K: 2 };
/** Every holder has its own third of a step, so no two calls ever fall together. */
export const at = (who: Who, step: number): number => (step >= LAST ? Infinity : step * 3 + SHIFT[who]);

export interface State {
  spans: Record<Who, Span>;
  /** The driver takes a reference for its pointer. */
  counted: boolean;
  permanent: boolean;
}

export const STORY: State = { spans: { A: [1, 8], K: [3, 15], B: [10, 17] }, counted: true, permanent: false };

export interface Segment { from: number; to: number; handles: number; refs: number; named: boolean }
export interface Ending { at: number; by: Who }
export interface Obj {
  from: number;
  handles: Who[];
  /** The driver holds a counted pointer to it. */
  pointer: boolean;
  nameGone: Ending | null;
  freed: Ending | null;
  segments: Segment[];
}
export interface Result {
  objects: Obj[];
  /** Which object each one holds; null for a driver that asked through a handle that wasn't open. */
  holds: Record<Who, number | null>;
  /** From when the driver's pointer leads to freed memory. */
  stale: number | null;
}

const last = (ends: Ending[]): Ending | null => {
  const end = ends.reduce((a, b) => (b.at > a.at ? b : a));
  return end.at === Infinity ? null : end;
};

export function run(s: State): Result {
  const start = (w: Who) => at(w, s.spans[w][0]);
  const end = (w: Who): Ending => ({ at: at(w, s.spans[w][1]), by: w });
  const [first, second]: Who[] = start("A") < start("B") ? ["A", "B"] : ["B", "A"];
  const shared = s.permanent || start(second) < end(first).at;
  const groups: Who[][] = shared ? [[first, second]] : [[first], [second]];
  const holds: Result["holds"] = { A: 0, B: 0, K: null };
  if (!shared) holds[second] = 1;
  if (start("K") > start("A") && start("K") < end("A").at) holds.K = holds.A;

  const objects = groups.map((handles, i): Obj => {
    const pointer = s.counted && holds.K === i;
    const nameGone = s.permanent ? null : last(handles.map(end));
    const freed = s.permanent ? null : last([...handles, ...(pointer ? (["K"] as Who[]) : [])].map(end));
    const holders = pointer ? [...handles, "K" as Who] : handles;
    const from = start(handles[0]);
    const cuts = [...new Set(holders.flatMap((w) => [start(w), end(w).at]))].filter((t) => t >= from).sort((a, b) => a - b);
    if (cuts[cuts.length - 1] !== Infinity && !freed) cuts.push(Infinity);
    const open = (w: Who, t: number) => start(w) <= t && t < end(w).at;
    const segments = cuts.slice(0, -1).map((t, j): Segment => {
      const n = handles.filter((w) => open(w, t)).length;
      return { from: t, to: cuts[j + 1], handles: n, refs: holders.filter((w) => open(w, t)).length + (s.permanent ? 1 : 0), named: s.permanent || n > 0 };
    });
    return { from, handles, pointer, nameGone, freed, segments };
  });

  const target = holds.K === null ? null : objects[holds.K];
  const stale = target?.freed && target.freed.at < end("K").at ? target.freed.at : null;
  return { objects, holds, stale };
}

/** Moves one end, or the whole span, keeping it at least a step long. */
export function drag([from, to]: Span, part: "from" | "to" | "both", step: number): Span {
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
  if (part === "from") return [clamp(step, 0, to - 1), to];
  if (part === "to") return [from, clamp(step, from + 1, LAST)];
  const long = to - from;
  const start = clamp(step, 0, LAST - long);
  return [start, start + long];
}

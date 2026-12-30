// Where each of 100 readers' next book was dropped, from recorded places.
// readers.json comes from export_figures.py: for every candidate set and
// ranker, the 0-based place the ranker gave the book, or -1 if retrieval
// had not passed it on.

export type Source = "als" | "pop" | "recent";
export type Ranker = "plain" | "trained" | "perfect";
export interface Setting { source: Source; kept: number; ranker: Ranker }
export interface Reader {
  last: string[];
  next: string;
  /** 1-based place among all books the reader hasn't rated, by each source. */
  als: number;
  recent: number;
  plain: number[];
  trained: number[];
}

export const SOURCES: Source[] = ["als", "pop", "recent"];
export const KEPT = [50, 200, 1000];
export const RANKERS: Ranker[] = ["plain", "trained", "perfect"];
export const SHOWN = 10;
export const START: Setting = { source: "als", kept: 200, ranker: "trained" };

export const setIndex = (s: Setting): number => KEPT.indexOf(s.kept) * SOURCES.length + SOURCES.indexOf(s.source);

/** The ranker's 0-based place for the book, or -1 if it never saw it. */
export function place(r: Reader, s: Setting): number {
  const got = r.trained[setIndex(s)];
  if (got < 0) return -1;
  return s.ranker === "perfect" ? 0 : r[s.ranker][setIndex(s)];
}

/** 0 lost at retrieval, 1 lost at ranking, 2 shown. */
export function bin(r: Reader, s: Setting): 0 | 1 | 2 {
  const p = place(r, s);
  return p < 0 ? 0 : p < SHOWN ? 2 : 1;
}

export function counts(readers: Reader[], s: Setting): [number, number, number] {
  const c: [number, number, number] = [0, 0, 0];
  for (const r of readers) c[bin(r, s)]++;
  return c;
}

export function parse(state: string): Setting {
  const [source, kept, ranker] = state.split(" ");
  return { source: source as Source, kept: Number(kept), ranker: ranker as Ranker };
}

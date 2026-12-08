// A reduce-side sort-merge join of eight real flights with a dimension table,
// stepped through the stages of one MapReduce job: input splits, map,
// sort-and-spill, shuffle, merge, reduce. The partitioner is Hadoop's default
// HashPartitioner on Text keys, so each record lands on the reducer a Hadoop
// job would send it to. The records and the measured reduce tasks come from
// the harness beside the note (ch10-batch-processing-experiments); the test
// checks every stage against that harness's Python trace.

import figureJson from "../../../../../../content/systems/databases/derived-data/ch10-batch-processing-experiments/figure.json";

export type Mode = "tailnum" | "carrier";
export const MODES: Mode[] = ["tailnum", "carrier"];
export const R = 4;
export const STEPS = 6;

interface Flight {
  carrier: string;
  flight: string;
  tailnum: string;
  origin: string;
  dest: string;
  dep: string;
}
interface MeasuredReducer {
  records: number;
  out: number;
  ms: number;
  ms_min: number;
  ms_max: number;
}
interface FigureData {
  flights_total: number;
  planes_total: number;
  airlines_total: number;
  sample: Flight[];
  dims: Record<Mode, { key: string; label: string }[]>;
  measured: Record<Mode, { reducers: MeasuredReducer[]; runs: number }>;
  carrier_hist: Record<string, number>;
}
export const DATA = figureJson as unknown as FigureData;

/** org.apache.hadoop.io.Text.hashCode: h = 31h + b over the UTF-8 bytes (as signed Java bytes), from h = 1. */
export function textHash(key: string): number {
  let h = 1;
  for (const b of new TextEncoder().encode(key)) h = (Math.imul(31, h) + (b > 127 ? b - 256 : b)) | 0;
  return h;
}

/** HashPartitioner.getPartition: (hashCode & Integer.MAX_VALUE) % numReduceTasks. */
export function partition(key: string, r: number = R): number {
  return (textHash(key) & 0x7fffffff) % r;
}

/** A record as it moves through the job. tag 0 is a dimension row, tag 1 a flight. */
export interface Rec {
  key: string;
  tag: 0 | 1;
  id: string;
  /** Flight number, or the dimension row's description. */
  label: string;
  /** What a narrow chip shows: the aircraft model without its maker, or the airline's first word. */
  short: string;
  part: number;
}

/** "Boeing 737-824" becomes "737-824"; "United Air Lines Inc." becomes "United". */
export function shortLabel(mode: Mode, label: string): string {
  const words = label.split(" ");
  if (words.length < 2) return label;
  return mode === "tailnum" ? words.slice(1).join(" ") : words[0];
}

/** Map side order and merge order: (key, tag), so a key's dimension row comes first. */
export function cmp(a: Rec, b: Rec): number {
  return a.key < b.key ? -1 : a.key > b.key ? 1 : a.tag - b.tag;
}

/** Merges sorted runs, taking from the earliest run on ties, like heapq.merge. */
export function merge(runs: Rec[][]): Rec[] {
  const idx = runs.map(() => 0);
  const out: Rec[] = [];
  for (;;) {
    let best = -1;
    for (let i = 0; i < runs.length; i++) {
      if (idx[i] >= runs[i].length) continue;
      if (best < 0 || cmp(runs[i][idx[i]], runs[best][idx[best]]) < 0) best = i;
    }
    if (best < 0) return out;
    out.push(runs[best][idx[best]++]);
  }
}

export interface Joined {
  flight: Rec;
  dim: Rec;
}

export interface Trace {
  mode: Mode;
  /** Three input splits: flights 1-4, flights 5-8, the dimension rows. */
  splits: Rec[][];
  /** maps[m][p]: map task m's sorted run for reducer p. */
  maps: Rec[][][];
  /** runs[p][m]: what reducer p fetched from map task m (the same arrays as maps[m][p]). */
  merged: Rec[][];
  outputs: Joined[][];
}

export function trace(mode: Mode): Trace {
  const flights: Rec[] = DATA.sample.map((f, i) => {
    const key = f[mode];
    const label = `${f.carrier} ${f.flight}`;
    return { key, tag: 1, id: `F${i}`, label, short: label, part: partition(key) };
  });
  const dims: Rec[] = DATA.dims[mode].map((d) => ({ key: d.key, tag: 0, id: `D:${d.key}`, label: d.label, short: shortLabel(mode, d.label), part: partition(d.key) }));
  const splits = [flights.slice(0, 4), flights.slice(4), dims];
  const maps = splits.map((split) => {
    const parts: Rec[][] = Array.from({ length: R }, () => []);
    for (const rec of split) parts[rec.part].push(rec);
    // Array.prototype.sort is stable, so equal (key, tag) pairs keep input order, as in Python.
    for (const p of parts) p.sort(cmp);
    return parts;
  });
  const merged: Rec[][] = [];
  const outputs: Joined[][] = [];
  for (let p = 0; p < R; p++) {
    const m = merge(maps.map((runs) => runs[p]));
    merged.push(m);
    const out: Joined[] = [];
    let cur: string | null = null;
    let dim: Rec | null = null;
    for (const rec of m) {
      if (rec.key !== cur) {
        cur = rec.key;
        dim = null;
      }
      if (rec.tag === 0) dim = rec;
      else if (dim) out.push({ flight: rec, dim });
    }
    outputs.push(out);
  }
  return { mode, splits, maps, merged, outputs };
}

export const DIM_NAME: Record<Mode, { table: string; row: string; key: string }> = {
  tailnum: { table: "planes", row: "plane", key: "tail number" },
  carrier: { table: "airlines", row: "airline", key: "carrier code" },
};

export const STEP_TITLES = ["Input splits", "Map", "Sort and spill", "Shuffle", "Merge", "Reduce"];

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The explanation shown for a step, computed from the trace. */
export function explain(t: Trace, step: number): string {
  const d = DIM_NAME[t.mode];
  const loads = t.merged.map((m) => m.length);
  const total = loads.reduce((a, b) => a + b, 0);
  const top = loads.indexOf(Math.max(...loads));
  const rows = t.outputs.reduce((a, o) => a + o.length, 0);
  switch (step) {
    case 0:
      return `Map tasks 1 and 2 each read four flights; map task 3 reads the ${d.table} table (only the ${plural(t.splits[2].length, "row")} whose keys occur in the sample are drawn).`;
    case 1:
      return `Each map task emits every record under its ${d.key}. HashPartitioner sends it to reducer hash(key) mod ${R}; the color is that reducer.`;
    case 2:
      return `Each map task sorts its output by reducer, then by key, with ${d.row} rows before flights of the same key, and spills one sorted run per reducer to local disk.`;
    case 3:
      return `Reducer r fetches run r from every map task. Records per reducer: ${loads.join(", ")}; reducer ${top} holds ${loads[top]} of ${total}.`;
    case 4:
      return `Each reducer merges its sorted runs into one stream, so each key's ${d.row} row arrives just before that key's flights.`;
    default:
      return `Each reducer keeps the current ${d.row} row in memory and emits one joined row per flight: ${plural(rows, "joined row")} in all, ${loads.map((_, p) => t.outputs[p].length).join(", ")} per reducer.`;
  }
}

export interface Reserve {
  map: number;
  mapHeads: number;
  reduce: number;
  reduceHeads: number;
}

/**
 * The most records and the most run headings any column of a mode shows over
 * the steps (step 3's runs for a map, step 4's runs for a reducer). The two are
 * counted apart because a heading is shorter than a record; taking each maximum
 * on its own can only over-reserve.
 */
export function reserve(mode: Mode): Reserve {
  const t = trace(mode);
  const heads = (runs: Rec[][]) => runs.filter((r) => r.length).length;
  const mapCols = [0, 1, 2];
  const redCols = Array.from({ length: R }, (_, p) => p);
  return {
    map: Math.max(...mapCols.map((m) => t.splits[m].length)),
    mapHeads: Math.max(...mapCols.map((m) => heads(t.maps[m]))),
    reduce: Math.max(...redCols.map((p) => t.merged[p].length)),
    reduceHeads: Math.max(...redCols.map((p) => heads(t.maps.map((runs) => runs[p])))),
  };
}

/** Records per reducer for the whole dataset from the carrier histogram, plus one airline row per carrier. */
export function carrierLoads(r: number = R): number[] {
  const loads = Array.from({ length: r }, () => 0);
  for (const [key, n] of Object.entries(DATA.carrier_hist)) loads[partition(key, r)] += n + 1;
  return loads;
}

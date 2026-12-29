// The five passes over the same drawing: what each one starts from and which
// parts of it the reader can change.

import { HEADER, type Path } from "./model.ts";

export interface View {
  path: Path;
  /** Rates a link steps through when it is pressed. With only one, it can't be pressed. */
  rates: number[];
  /** Seconds and metres of one unit on the axes, with names. */
  unit: { s: number; time: string; m: number; dist: string };
  /** Longest time drawn, in units, and the spacing of its lines. */
  max: number;
  tick: number;
  /** Height of the drawing in px. */
  height: number;
  can: { wire?: boolean; place?: boolean; count?: boolean; packets?: boolean; cut?: boolean };
  /** Compare the arrival with this path's, in the drawing and, with say, in the line below at all times. */
  against?: { path: (now: Path) => Path; label: string; say?: boolean };
  label: string;
}

const M = 1e6; // 1,000 km
const long = (cuts: number[]): Path => {
  const at = [0, ...cuts, 1];
  return { links: at.slice(1).map((x, i) => ({ rate: 1e9, length: (x - at[i]) * M })), cut: cuts.map(() => false), bytes: 150_000, packets: 1, header: 0 };
};
const at = (rates: number[], path: Path): Path => ({ ...path, links: path.links.map((l, i) => ({ ...l, rate: rates[i] })) });
const km = { s: 1e-3, time: "ms", m: 1e3, dist: "km" };

export const VIEWS: Record<string, View> = {
  wire: { path: long([]), rates: [1e9, 1e10, 2e8], unit: km, max: 11, tick: 2, height: 374, can: { wire: true }, label: "One link" },
  switches: { path: long([0.3, 0.65]), rates: [1e9, 1e10], unit: km, max: 10, tick: 2, height: 380, can: { place: true, count: true }, label: "Two switches" },
  packets: {
    path: { ...long([0.3, 0.65]), packets: 8, header: HEADER },
    rates: [1e9],
    unit: km,
    max: 9.5, // room for the name under the dashed line
    tick: 2,
    height: 361,
    can: { packets: true },
    against: { path: (p) => ({ ...p, packets: 1 }), label: "sent whole" },
    label: "Packets",
  },
  // At the scale of the one before, 38 px a millisecond.
  upgrade: {
    path: { ...at([1e10, 1e10, 1e9], long([0.3, 0.65])), packets: 103, header: HEADER },
    rates: [1e9, 1e10],
    unit: km,
    max: 7.5,
    tick: 2,
    height: 285,
    can: {},
    against: { path: (p) => at([1e9, 1e9, 1e9], p), label: "At 1 Gbit/s throughout", say: true },
    label: "One slow link",
  },
  building: {
    path: { links: [1, 1, 1].map(() => ({ rate: 1e10, length: 100 })), cut: [true, true], bytes: 1500, packets: 1, header: 0 },
    rates: [1e10, 4e10],
    unit: { s: 1e-6, time: "µs", m: 1, dist: "m" },
    max: 5.5,
    tick: 1,
    height: 330,
    can: { cut: true },
    against: { path: (p) => ({ ...p, cut: [true, true], links: p.links.map((l) => ({ ...l, rate: 1e10 })) }), label: "With 10 Gbit/s and cut-through all the way" },
    label: "One building",
  },
};

export const MAX_SWITCHES = 3;
export const MAX_PACKETS = 1000;
/** Switches keep this share of the path between them, so that their labels fit. */
export const GAP = 0.23;

/** Where the switches stand, as shares of the path. */
export function places(path: Path): number[] {
  const total = path.links.reduce((s, l) => s + l.length, 0);
  let x = 0;
  return path.links.slice(0, -1).map((l) => (x += l.length) / total);
}

export function place(path: Path, at: number[]): Path {
  const total = path.links.reduce((s, l) => s + l.length, 0);
  const x = [0, ...at, 1];
  return { ...path, links: x.slice(1).map((b, i) => ({ rate: path.links[i]?.rate ?? path.links.at(-1)!.rate, length: (b - x[i]) * total })), cut: at.map((_, i) => path.cut[i] ?? false) };
}

/** Moves switch i to x, as far as its neighbours let it. */
export function drag(path: Path, i: number, x: number): Path {
  const at = places(path);
  const low = (at[i - 1] ?? 0) + GAP;
  const high = (at[i + 1] ?? 1) - GAP;
  at[i] = Math.min(high, Math.max(low, x));
  return place(path, at);
}

/** The same path with n switches, evenly spread. */
export const withSwitches = (path: Path, n: number): Path =>
  place(path, Array.from({ length: n }, (_, i) => (i + 1) / (n + 1)));

/** The packet slider runs from 0 to 300 and counts in powers of ten. */
export const fromSlider = (v: number): number => Math.round(10 ** (v / 100));
export const toSlider = (k: number): number => Math.round(100 * Math.log10(k));

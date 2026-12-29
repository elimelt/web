// Two phone cells, three places for a jumper wire, and a phone that takes the
// same power at any voltage. Everything the figure prints is solved here. No DOM.

import { solve, type Part } from "#lib/schematic.ts";

export const VOLTS = 3.8;
export const AMP_HOURS = 2.9;
/** What Apple's 16 days of standby come to for one cell. */
export const WATTS = (VOLTS * AMP_HOURS) / (16 * 24);

export type Jumper = "top" | "bottom" | "slant";
export interface State {
  top: boolean;
  bottom: boolean;
  slant: boolean;
  /** Cell 1 stands on its head. */
  turned: boolean;
}

export const WIRINGS: Record<string, State> = {
  series: { top: false, bottom: false, slant: true, turned: false },
  parallel: { top: true, bottom: true, slant: false, turned: false },
  opposed: { top: false, bottom: false, slant: true, turned: true },
};
export const START = WIRINGS.series;

// Cell 1 stands between a1 and a0, cell 2 between b1 and b0. The phone's leads
// never move: + on b1, − on a0. A cell gets an ohm inside, so that two of
// them side by side have one answer and a short shows as amps. The volts printed
// are those without a load.
const INSIDE = 1;
function parts(s: State): Part[] {
  const list: Part[] = [
    { id: "cell1", kind: "V", a: "a+", b: "a0", value: s.turned ? -VOLTS : VOLTS },
    { id: "inside1", kind: "R", a: "a+", b: "a1", value: INSIDE },
    { id: "cell2", kind: "V", a: "b+", b: "b0", value: VOLTS },
    { id: "inside2", kind: "R", a: "b+", b: "b1", value: INSIDE },
  ];
  if (s.top) list.push({ id: "top", kind: "wire", a: "a1", b: "b1" });
  if (s.bottom) list.push({ id: "bottom", kind: "wire", a: "a0", b: "b0" });
  if (s.slant) list.push({ id: "slant", kind: "wire", a: "a1", b: "b0" });
  return list;
}

/** The cells that a wiring shorts: they push amps with no phone attached. */
export function shorted(s: State): number[] {
  const bare = solve(parts(s), "a0");
  return [1, 2].filter((n) => Math.abs(bare.through(`inside${n}`)) > 1);
}

export interface Pack {
  /** Volts between the phone's leads; 0 when nothing connects them. */
  volts: number;
  /** Amps through the phone, and out of each cell's + end. */
  amps: number;
  cells: [number, number];
  /** What the pack gives before the first cell in use is empty. */
  ampHours: number;
  wattHours: number;
  hours: number;
  runs: boolean;
}

export function pack(s: State): Pack {
  const open = solve(parts(s), "a0").at("b1");
  const volts = Number.isFinite(open) && Math.abs(open) > 1e-6 ? open : 0;
  const nothing: Pack = { volts, amps: 0, cells: [0, 0], ampHours: 0, wattHours: 0, hours: 0, runs: false };
  if (volts <= 0) return nothing;
  const amps = WATTS / volts;
  const on = solve([...parts(s), { id: "phone", kind: "I", a: "b1", b: "a0", value: amps }], "a0");
  const cells: [number, number] = [on.through("inside1") * (s.turned ? -1 : 1), on.through("inside2")];
  const hours = Math.min(...cells.map((i) => (i > 1e-9 ? AMP_HOURS / i : Infinity)));
  return { volts, amps, cells, ampHours: amps * hours, wattHours: WATTS * hours, hours, runs: true };
}

/** One change by the reader, unless it would short a cell. */
export function change(s: State, what: Jumper | "turned"): { state: State; shorts: number[] } {
  const next = { ...s, [what]: !s[what] };
  const shorts = shorted(next);
  return shorts.length ? { state: s, shorts } : { state: next, shorts };
}

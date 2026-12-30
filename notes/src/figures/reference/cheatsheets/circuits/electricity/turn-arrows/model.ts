// Two sources and three resistors that meet at one node, solved with each
// current drawn in either direction. Volts, kilohms and milliamps throughout.

export type Name = "1" | "2" | "3";
export const NAMES: readonly Name[] = ["1", "2", "3"];

export interface Branch {
  /** Volts at the end that isn't the node. */
  far: number;
  /** What that end is called. */
  place: string;
  /** Kilohms between that end and the node. */
  k: number;
}
export const BRANCHES: Record<Name, Branch> = {
  "1": { far: 9, place: "9 V", k: 1 },
  "2": { far: 5, place: "5 V", k: 2 },
  "3": { far: 0, place: "ground", k: 2 },
};

/** For each current, whether its arrow points into the node. */
export type State = Record<Name, boolean>;
export const START: State = { "1": true, "2": true, "3": false };
export const turn = (s: State, n: Name): State => ({ ...s, [n]: !s[n] });

/** I = slope · V + fixed, for the current as it is drawn. */
const line = (s: State, n: Name): { slope: number; fixed: number } => {
  const { far, k } = BRANCHES[n];
  return s[n] ? { slope: -1 / k, fixed: far / k } : { slope: 1 / k, fixed: -far / k };
};

/** The node's voltage, from "what is drawn in equals what is drawn out". */
export function node(s: State): number {
  let slope = 0;
  let fixed = 0;
  for (const n of NAMES) {
    const l = line(s, n);
    const side = s[n] ? 1 : -1;
    slope += side * l.slope;
    fixed += side * l.fixed;
  }
  return -fixed / slope;
}
export const amps = (s: State, n: Name): number => line(s, n).slope * node(s) + line(s, n).fixed;

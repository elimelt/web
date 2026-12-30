// Two rows, and blocks of columns that also cover them. Sets are taken in some
// order, and each new element pays an equal share of the pick that covers it.
// The payments prove how many sets every cover needs, whatever the order was.

export interface SetOnOffer {
  name: string;
  kind: "row" | "block";
  cells: number[];
}

/** Two rows of 2^m - 1 elements, then m blocks, the widest first. */
export function offer(m: number): SetOnOffer[] {
  const columns = 2 ** m - 1;
  const row = (r: number) => Array.from({ length: columns }, (_, c) => r * columns + c);
  const sets: SetOnOffer[] = [
    { name: "Top row", kind: "row", cells: row(0) },
    { name: "Bottom row", kind: "row", cells: row(1) },
  ];
  let from = 0;
  for (let w = 2 ** (m - 1); w >= 1; w /= 2) {
    const cols = Array.from({ length: w }, (_, c) => from + c);
    sets.push({ name: `Block of ${2 * w}`, kind: "block", cells: [...cols, ...cols.map((c) => c + columns)] });
    from += w;
  }
  return sets;
}

export interface Run {
  picks: { set: number; covers: number }[];
  /** An element pays 1 / share. Zero: not covered yet. */
  share: number[];
  /** New elements that each set would cover now. */
  fresh: number[];
  /** What the elements of each set pay together. */
  gets: number[];
  most: number;
  left: number;
  /** Every cover has at least this many sets. */
  floor: number;
}

/** Takes the sets in this order. A set that brings nothing new is not taken. */
export function run(sets: SetOnOffer[], order: number[]): Run {
  const share: number[] = Array(2 * sets[0].cells.length).fill(0);
  const picks: Run["picks"] = [];
  const count = (i: number) => sets[i].cells.filter((e) => !share[e]).length;
  for (const set of order) {
    const covers = count(set);
    if (!covers) continue;
    picks.push({ set, covers });
    for (const e of sets[set].cells) share[e] ||= covers;
  }
  const gets = sets.map((s) => s.cells.reduce((sum, e) => sum + (share[e] ? 1 / share[e] : 0), 0));
  const most = Math.max(...gets);
  return {
    picks,
    share,
    fresh: sets.map((_, i) => count(i)),
    gets,
    most,
    left: share.filter((x) => !x).length,
    floor: picks.length ? Math.ceil(picks.length / most - 1e-9) : 0,
  };
}

export function greedy(sets: SetOnOffer[]): number[] {
  const order: number[] = [];
  for (let now = run(sets, []); now.left; now = run(sets, order)) order.push(now.fresh.indexOf(Math.max(...now.fresh)));
  return order;
}

/** A press takes a set or gives it back. Once all is covered, a press on another set starts over with it. */
export function press(sets: SetOnOffer[], order: number[], set: number): number[] {
  const next = order.includes(set) ? order.filter((x) => x !== set) : run(sets, order).left ? [...order, set] : [set];
  return run(sets, next).picks.map((p) => p.set);
}

export const SETS = offer(3);
export const STATES: Record<string, number[]> = { greedy: greedy(SETS), rows: [0, 1], none: [] };

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five"];
/** At most two decimals, and none that aren't needed. */
export const decimal = (x: number): string => String(Math.round(x * 100) / 100);

export function sentence(r: Run): string {
  const n = r.picks.length;
  if (!n) return "No set is taken yet.";
  const taken = `${NUMBERS[n]} set${n === 1 ? "" : "s"} taken`;
  if (r.left) return `${taken}, and ${r.left} element${r.left === 1 ? " is" : "s are"} not covered yet.`;
  const quotient = n / r.most;
  const whole = Math.abs(quotient - r.floor) < 1e-9;
  return `${taken}. The charges add up to ${n}, and to at most ${decimal(r.most)} in any one set, so every cover has at least ${`${n} ÷ ${decimal(r.most)} = ${decimal(quotient)} sets`.replaceAll(" ", "\u00a0")}${whole ? "" : `, which means ${r.floor}`}.`;
}

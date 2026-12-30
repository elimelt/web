// The searches behind the figure; the page doesn't load this file. search()
// finds the length of the shortest run that chooses two values, breadth first.
// drawing() picks, of all runs that long, the one with the fewest columns.
import { chosen, columns, replay, start, step, twoValues, type Rules, type State } from "./model.ts";

const MOVES: string[] = [];
for (const n of "123") {
  for (const a of "123") MOVES.push(`a${a}${n}`, `c${a}${n}`);
  for (const v of "xy") MOVES.push(`i${n}${v}`);
}

const keyOf = (s: State, last: boolean): string =>
  s.issued.join("") + "|" + s.issued.map((v) => (v ? 1 : 0)).join("") + s.acc.map((p) => p.accepted.slice(1).map(Number).join("") + (last ? p.last : "") + p.answers.slice(1).map((x) => x + 1).join("")).join("");

export interface Found {
  /** Length of the shortest run that chooses two values, or null. */
  length: number | null;
  /** States seen, up to and including that length, or all there are. */
  states: number;
}

export function search(r: Rules): Found {
  const id = (s: State) => keyOf(s, r.report === "last");
  const seen = new Set<string>([id(start())]);
  let level = [start()];
  for (let length = 0; level.length; length++) {
    if (level.some((s) => twoValues(s, r.need))) return { length, states: seen.size };
    const next: State[] = [];
    for (const s of level) {
      for (const m of MOVES) {
        const t = step(s, r, m);
        if (!t) continue;
        const k = id(t);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push(t);
      }
    }
    level = next;
  }
  return { length: null, states: seen.size };
}

/** The run to draw: one of `length` steps that chooses two values, or if no run does, the shortest that chooses two proposals. */
export function drawing(r: Rules, length: number | null): string[] {
  if (length !== null) {
    const run = best(r, length, true);
    if (!run) throw new Error(`no run of ${length} steps`);
    return run;
  }
  for (let goal = 2 + 2 * r.need; ; goal++) {
    const run = best(r, goal, false);
    if (run) return run;
  }
}

/**
 * Of all runs of `goal` steps that end in a goal state, the one with the fewest columns, then the first alphabetically.
 * A run is followed as (state, last column); the cheapest prefix for each is kept.
 */
function best(r: Rules, goal: number, differ: boolean): string[] | null {
  type Prefix = { s: State; cost: number; run: string };
  const id = (s: State) => keyOf(s, r.report === "last");
  let layer = new Map<string, Prefix>([["", { s: start(), cost: 0, run: "" }]]);
  const better = (a: Prefix, b: Prefix | undefined) => !b || a.cost < b.cost || (a.cost === b.cost && a.run < b.run);
  // Renaming loses nothing: the first proposal issued carries x, acceptors first appear in order, and are in order within a column.
  for (let d = 0; d < goal; d++) {
    const next = new Map<string, Prefix>();
    for (const p of layer.values()) {
      const prev = p.run.slice(-3);
      const group = prev[0] === "i" ? prev : prev[0] + prev[2];
      for (const m of MOVES) {
        const g = m[0] === "i" ? m : m[0] + m[2];
        if (g === group && m[1] < prev[1]) continue;
        if (m[0] === "i" ? m[2] === "y" && !/x/.test(p.run) : Number(m[1]) > 1 && !new RegExp(`[ac]${Number(m[1]) - 1}`).test(p.run)) continue;
        const t = step(p.s, r, m);
        if (!t) continue;
        const q = { s: t, cost: p.cost + (g === group ? 0 : 1), run: `${p.run} ${m}` };
        if (hopeless(t, r, goal - d - 1, differ)) continue;
        const k = `${id(t)} ${g} ${m[1]}`;
        if (better(q, next.get(k))) next.set(k, q);
      }
    }
    layer = next;
  }
  let win: Prefix | undefined;
  for (const p of layer.values()) if ((differ ? twoValues(p.s, r.need) : chosen(p.s, r.need).length > 1) && better(p, win)) win = p;
  if (!win) return null;
  const run = win.run.trim().split(" ");
  replay(run, r);
  if (columns(run).length !== win.cost) throw new Error("columns");
  return run;
}

/** Two proposals have to be issued and accepted `need` times each: drop a prefix with too few steps left for that. */
function hopeless(s: State, r: Rules, left: number, differ: boolean): boolean {
  let least = Infinity;
  for (const [m, n] of [[1, 2], [1, 3], [2, 3]]) {
    if (differ && s.issued[m] && s.issued[m] === s.issued[n]) continue;
    let cost = 0;
    for (const k of [m, n]) {
      if (!s.issued[k]) cost += 1 + Math.max(0, r.wait - s.acc.filter((p) => p.answers[k] >= 0).length);
      cost += Math.max(0, r.need - s.acc.filter((p) => p.accepted[k]).length);
    }
    least = Math.min(least, cost);
  }
  return least > left;
}

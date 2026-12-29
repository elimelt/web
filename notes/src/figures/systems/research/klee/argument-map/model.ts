// expand.c, executed on two unknown characters. A path's condition is a list
// of tests, each about one character, so the set of arguments that satisfies
// it is a set of first characters times a set of second ones, and
// intersecting those sets decides every question. KLEE asks a solver (STP).

export const N = 128;
export const chars = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));

export interface Condition {
  line: number;
  at: number;
  text: string;
}

export interface Path {
  /** Which values of each character take this path. */
  sets: boolean[][];
  conditions: Condition[];
  /** Lines of expand.c that run, in order of first use. */
  lines: number[];
  /** The line that reads past the terminating zero. */
  crash: number | null;
  size: number;
  /** One member, as the solver would return. */
  pick: string;
}

type Branch = (line: number, at: number, yes: string, no: string, test: (c: number) => boolean) => boolean;
class Crash extends Error {}

const code = (c: string) => c.charCodeAt(0);

/** expand.c, statement by statement. `branch` says which way each test goes. */
function program(branch: Branch, run: (line: number) => void): number | null {
  let s = 0;
  // Every read checks its bounds: the string must not have ended before it.
  const load = (line: number, at: number) => {
    run(line);
    for (let k = 0; k < at; k++) if (!branch(line, k, `a[${k}] != 0`, `a[${k}] == 0`, (c) => c !== 0)) throw new Crash(String(line));
    return at;
  };
  const is = (line: number, at: number, name: string, c: number) => branch(line, at, `a[${at}] == ${name}`, `a[${at}] != ${name}`, (x) => x === c);
  const ended = (line: number, at: number) => is(line, load(line, at), "0", 0);
  const octal = (line: number, at: number) =>
    branch(line, load(line, at), `a[${at}] >= '0'`, `a[${at}] < '0'`, (x) => x >= code("0")) && branch(line, at, `a[${at}] <= '7'`, `a[${at}] > '7'`, (x) => x <= code("7"));
  try {
    while (!ended(5, s)) {
      run(6);
      const c = s++;
      run(7);
      if (is(7, c, "'\\\\'", code("\\"))) {
        if (octal(8, s)) {
          run(9);
          for (let n = 0; run(10), n < 4 && octal(10, s); n++) {
            run(11);
            s++;
          }
          run(12);
        } else if (!ended(13, s)) {
          run(14);
          s++;
        }
      } else if ((run(16), is(16, c, "'['", code("[")))) {
        load(17, s++);
        if (!is(18, load(18, s++), "'-'", code("-"))) {
          run(19);
          run(20);
          s -= 2;
          run(21);
          continue;
        }
        load(23, s++);
        run(24);
        // Up to three characters, the range's end is the zero, so no turns.
        run(25);
        s++;
      } else {
        run(27);
      }
    }
  } catch (error) {
    if (error instanceof Crash) return Number(error.message);
    throw error;
  }
  return null;
}

/** Follows one known argument; bytes after its end are never looked at. */
export function trace(a: number[]): { lines: number[]; crash: number | null } {
  const lines = new Set<number>();
  const crash = program((_line, at, _yes, _no, test) => test(a[at] ?? 0), (line) => lines.add(line));
  return { lines: [...lines], crash };
}

const FAVOURITES = chars("Z0abcdefghijklmnopqrstuvwxyz!");
const choose = (set: boolean[]): number => FAVOURITES.find((c) => set[c]) ?? set.findIndex(Boolean);

export function text(a: number[]): string {
  const end = a.indexOf(0);
  return String.fromCharCode(...(end < 0 ? a : a.slice(0, end)));
}

/** Every path through expand.c for arguments of up to `length` characters. */
export function explore(length: number): Path[] {
  const found: Path[] = [];
  const todo: boolean[][] = [[]];
  while (todo.length) {
    // Replays the decisions so far, then takes "yes" and queues "no".
    const taken = todo.pop()!;
    const sets = Array.from({ length }, () => Array<boolean>(N).fill(true));
    const conditions: Condition[] = [];
    const lines = new Set<number>();
    let forks = 0;
    const crash = program(
      (line, at, yes, no, test) => {
        if (at >= length) return test(0);
        const can = sets[at].some((ok, c) => ok && test(c));
        const cannot = sets[at].some((ok, c) => ok && !test(c));
        if (!can || !cannot) return can;
        if (forks === taken.length) {
          todo.push([...taken, false]);
          taken.push(true);
        }
        const way = taken[forks++];
        sets[at] = sets[at].map((ok, c) => ok && test(c) === way);
        conditions.push({ line, at, text: way ? yes : no });
        return way;
      },
      (line) => lines.add(line),
    );
    found.push({
      sets,
      conditions,
      lines: [...lines],
      crash,
      size: sets.reduce((n, set) => n * set.filter(Boolean).length, 1),
      pick: text(sets.map(choose)),
    });
  }
  return found;
}

/** The 13 paths of the figure, largest set first. */
export const PATHS: Path[] = explore(2).sort((a, b) => b.size - a.size || Number(a.crash !== null) - Number(b.crash !== null) || (a.pick < b.pick ? -1 : 1));

/** Which path the argument (first, second) takes. */
export const pathOf = (first: number, second: number): number => PATHS.findIndex((p) => p.sets[0][first] && p.sets[1][second]);

export type Kind = "crash" | "bracket" | "escape" | "plain";
export const kind = (p: Path): Kind => (p.crash !== null ? "crash" : p.lines.includes(17) ? "bracket" : p.lines.includes(8) ? "escape" : "plain");

/** Mean number of paths that `throws` uniform random arguments reach. */
export const expected = (throws: number): number => PATHS.reduce((sum, p) => sum + 1 - (1 - p.size / N ** 2) ** throws, 0);

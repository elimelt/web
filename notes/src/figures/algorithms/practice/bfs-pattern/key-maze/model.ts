// The maze of the BFS pattern note, someone walking through it, and the two
// searches: one marks cells, the other marks (cell, key) pairs. The test
// compares the maze with bfs_pattern.py and the distances with networkx.

export const ROWS = [
  "#############",
  "#...........#",
  "#####.#.###.#",
  "#.#...#.....#",
  "#.#.#####.#.#",
  "#...#..S#.#.#",
  "#.###.#D###.#",
  "#K....#E....#",
  "#############",
];

export type Cell = readonly [row: number, col: number];
export interface State {
  cell: Cell;
  key: boolean;
}

export const DIRECTIONS = { up: [-1, 0], right: [0, 1], down: [1, 0], left: [0, -1] } as const;
export type Direction = keyof typeof DIRECTIONS;
export const WAYS = Object.keys(DIRECTIONS) as Direction[];

export const find = (mark: string): Cell => {
  const r = ROWS.findIndex((row) => row.includes(mark));
  return [r, ROWS[r].indexOf(mark)];
};
export const [START, KEY, DOOR, EXIT] = ["S", "K", "D", "E"].map(find);
/** Closing this cell of the right-hand corridor leaves only the way through the door. */
export const GATE: Cell = [3, 11];

export const same = (a: Cell, b: Cell): boolean => a[0] === b[0] && a[1] === b[1];
export const name = (c: Cell): string => `${c[0]},${c[1]}`;

/** Where one step leads, or null if a wall or the locked door is in the way. */
export function step({ cell, key }: State, way: Direction, blocked = false): State | null {
  const [dr, dc] = DIRECTIONS[way];
  const next: Cell = [cell[0] + dr, cell[1] + dc];
  const x = ROWS[next[0]][next[1]];
  if (x === "#" || (x === "D" && !key) || (blocked && same(next, GATE))) return null;
  return { cell: next, key: key || x === "K" };
}

/** Every position in a straight open line from here, nearest first. */
export function ahead(from: State, way: Direction): State[] {
  const out: State[] = [];
  for (let s = step(from, way); s; s = step(s, way)) out.push(s);
  return out;
}

export interface Mark extends State {
  steps: number;
}
export interface Search {
  /** In the order the search marks them, up to the step that reaches the exit. */
  marks: Mark[];
  route: State[] | null;
  /** The step of the last mark. */
  last: number;
}

/** Breadth-first search for the exit. `seen` holds cells, or cells with the key. */
export function search(seen: "cell" | "cell, key", blocked = false): Search {
  const label = (s: State) => (seen === "cell" ? name(s.cell) : `${name(s.cell)},${s.key}`);
  const first: Mark = { cell: START, key: false, steps: 0 };
  const marks = [first];
  const parent = new Map<Mark, Mark>();
  const held = new Set([label(first)]);
  let out: Mark | null = null;
  // marks doubles as the queue: nothing leaves it, `at` moves along it.
  for (let at = 0; at < marks.length; at++) {
    const u = marks[at];
    if (out && u.steps >= out.steps) break;
    for (const way of WAYS) {
      const v = step(u, way, blocked);
      if (!v || held.has(label(v))) continue;
      held.add(label(v));
      const mark = { ...v, steps: u.steps + 1 };
      parent.set(mark, u);
      marks.push(mark);
      if (same(v.cell, EXIT)) out ??= mark;
    }
  }
  const route: Mark[] = [];
  for (let m: Mark | undefined = out ?? undefined; m; m = parent.get(m)) route.unshift(m);
  return { marks, route: out ? route : null, last: marks.at(-1)!.steps };
}

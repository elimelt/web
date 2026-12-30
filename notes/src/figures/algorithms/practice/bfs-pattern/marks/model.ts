// Three small puzzles and one search. The queue holds everything a state needs,
// and `mark` says how much of it the search writes down as seen. The test compares
// answers and marks with test_bfs_pattern.py.

export type Cell = readonly [row: number, col: number];
interface State {
  cell: Cell;
  /** Flags picked up or walls broken, by name; empty where the puzzle has neither. */
  got: readonly string[];
  minute: number;
}

interface Choice {
  /** Completes "Mark the cell and ..." */
  label: string;
  mark: (s: State) => string;
}

export interface Puzzle {
  id: string;
  text: string;
  /** What a move costs, in the answer: a wait is no step. */
  unit: "steps" | "minutes";
  rows: readonly string[];
  choices: readonly Choice[];
  moves: (s: State) => State[];
  done: (s: State) => boolean;
}

export const name = (c: Cell): string => `${c[0]},${c[1]}`;
const around = ([r, c]: Cell): Cell[] => [[r - 1, c], [r, c + 1], [r + 1, c], [r, c - 1]];
const at = (rows: readonly string[], c: Cell): string | undefined => rows[c[0]]?.[c[1]];
export const find = (rows: readonly string[], mark: string): Cell => {
  const r = rows.findIndex((row) => row.includes(mark));
  return [r, rows[r].indexOf(mark)];
};
const add = (got: readonly string[], x: string): readonly string[] => (got.includes(x) ? got : [...got, x].sort());

const FLAGS = ["F.S..F"];
const WALLS = ["S.##..###", "##...#.#.", "#...#....", "..#...##E"];
const BRIDGES = ["S.B..B.B.E"];
const alone: Choice = { label: "nothing else", mark: () => "" };

export const PUZZLES: readonly Puzzle[] = [
  {
    id: "flags",
    text: "Pick up both flags.",
    unit: "steps",
    rows: FLAGS,
    choices: [alone, { label: "the number of flags collected", mark: (s) => `${s.got.length}` }, { label: "the set of flags collected", mark: (s) => s.got.join(" ") }],
    moves: (s) =>
      around(s.cell)
        .filter((c) => at(FLAGS, c))
        .map((cell) => ({ cell, got: at(FLAGS, cell) === "F" ? add(s.got, name(cell)) : s.got, minute: s.minute + 1 })),
    done: (s) => s.got.length === 2,
  },
  {
    id: "walls",
    text: "Reach the exit, breaking at most two walls.",
    unit: "steps",
    rows: WALLS,
    choices: [alone, { label: "the number of walls that may still be broken", mark: (s) => `${2 - s.got.length}` }, { label: "the set of walls broken", mark: (s) => s.got.join(" ") }],
    moves: (s) =>
      around(s.cell)
        .filter((c) => at(WALLS, c) && (at(WALLS, c) !== "#" || s.got.includes(name(c)) || s.got.length < 2))
        .map((cell) => ({ cell, got: at(WALLS, cell) === "#" ? add(s.got, name(cell)) : s.got, minute: s.minute + 1 })),
    done: (s) => at(WALLS, s.cell) === "E",
  },
  {
    id: "bridges",
    text: "Reach the exit. A bridge can be entered only at minutes 3, 6, 9 and so on. A step takes a minute, and so does waiting.",
    unit: "minutes",
    rows: BRIDGES,
    choices: [alone, { label: "the minute modulo 3", mark: (s) => `${s.minute % 3}` }, { label: "the minute", mark: (s) => `${s.minute}` }],
    moves: (s) => {
      const minute = s.minute + 1;
      const steps = around(s.cell).filter((c) => at(BRIDGES, c) && (at(BRIDGES, c) !== "B" || minute % 3 === 0));
      return [s.cell, ...steps].map((cell) => ({ cell, got: s.got, minute }));
    },
    done: (s) => at(BRIDGES, s.cell) === "E",
  },
];

export interface Result {
  /** Steps of the answer, or null if the search finds none. */
  steps: number | null;
  /** How many vertices were made of each cell, up to the step of the answer. */
  made: Map<string, number>;
  total: number;
}

export function search(p: Puzzle, choice: number): Result {
  const { mark } = p.choices[choice];
  const label = (s: State) => `${name(s.cell)} ${mark(s)}`;
  const first: State = { cell: find(p.rows, "S"), got: [], minute: 0 };
  const seen = new Set([label(first)]);
  const made = new Map<string, number>();
  let level = [first];
  for (let steps = 0; level.length; steps++) {
    for (const s of level) made.set(name(s.cell), (made.get(name(s.cell)) ?? 0) + 1);
    if (level.some(p.done)) return { steps, made, total: seen.size };
    level = level.flatMap(p.moves).filter((s) => !seen.has(label(s)) && seen.add(label(s)));
  }
  return { steps: null, made, total: seen.size };
}

/** The fewest steps: the last choice marks the whole state, so it can't go wrong. */
export const best = (p: Puzzle): number => search(p, p.choices.length - 1).steps!;

/** The choice shown first: the first that gives the fewest steps. Later ones make more vertices. */
export const enough = (p: Puzzle): number => p.choices.findIndex((_, i) => search(p, i).steps === best(p));

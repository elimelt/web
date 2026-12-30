// The bookkeeping of two tablets: what a flush, a split, a crash and a merge do
// to the files and to the METADATA rows that name them. Same rules as
// tablet.py beside the note. No DOM.

import { CELLS, build, type Cell } from "./table.ts";

export interface File {
  name: string;
  cells: Cell[];
}

export interface Entry {
  id: number;
  /** Rows [from, to) of the drawn part of the table, by rank. */
  from: number;
  to: number;
  server: number;
  files: string[];
  memory: Cell[];
}

export interface Store {
  rows: string[];
  files: File[];
  /** Files that no entry names any more; deleted by the next step. */
  dead: string[];
  entries: Entry[];
  servers: number[];
  nextFile: number;
  nextServer: number;
  nextEntry: number;
}

export type Op = "flush" | "split" | "crash" | "merge";

export interface Step {
  op: Op;
  text: string;
  /** Bytes read from files, written to files, and replayed from the log. */
  read: number;
  written: number;
  replayed: number;
}

const size = (cells: readonly Cell[]): number => cells.reduce((n, c) => n + c.bytes, 0);
const TAKE = [3, 4];

/** Two neighbouring tablets of the link table, three flushed files each, the newest links still in memory. */
export function start(): Store {
  const tablets = build();
  const from = tablets[TAKE[0] - 1].end!;
  const to = tablets[TAKE[1]].end!;
  const cells = CELLS.filter((c) => c.row > from && c.row <= to);
  const rows = [...new Set(cells.map((c) => c.row))];
  const cut = rows.indexOf(tablets[TAKE[0]].end!) + 1;
  const files: File[] = [];
  const entries = [0, 1].map((i): Entry => {
    const span = i ? [cut, rows.length] : [0, cut];
    const mine = cells.filter((c) => c.row > (i ? rows[cut - 1] : "") && c.row <= rows[span[1] - 1]).sort((a, b) => a.at - b.at);
    const names: string[] = [];
    let memory: Cell[] = [];
    for (const c of mine) {
      memory.push(c);
      if (names.length < 3 && size(memory) >= 14 * 1024) {
        names.push(`f${files.length + 1}`);
        files.push({ name: names.at(-1)!, cells: memory });
        memory = [];
      }
    }
    return { id: i, from: span[0], to: span[1], server: i + 1, files: names, memory };
  });
  return { rows, files, dead: [], entries, servers: [1, 2, 3], nextFile: files.length + 1, nextServer: 4, nextEntry: 2 };
}

const has = (s: Store, e: Entry, c: Cell): boolean => c.row >= s.rows[e.from] && c.row <= s.rows[e.to - 1];

export const inEntry = (s: Store, e: Entry): Cell[] => s.files.filter((f) => e.files.includes(f.name)).flatMap((f) => f.cells.filter((c) => has(s, e, c)));

export const canDo = (s: Store, id: number, op: Op): boolean => {
  const e = s.entries.find((x) => x.id === id)!;
  if (op === "flush") return e.memory.length > 0;
  if (op === "split") return s.entries.length < 6 && e.to - e.from >= 40;
  if (op === "merge") return e.files.length > 1 || inEntry(s, e).length < size1(s, e);
  return true;
};
/** Cells in the files an entry names, its own or not. */
const size1 = (s: Store, e: Entry): number => s.files.filter((f) => e.files.includes(f.name)).reduce((n, f) => n + f.cells.length, 0);

const list = (names: readonly (string | number)[]): string => (names.length < 2 ? `${names[0]}` : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** One step on the chosen entry. Returns a new store; the old one is left alone. */
export function apply(old: Store, id: number, op: Op): { store: Store; step: Step; chosen: number } {
  const s: Store = {
    ...old,
    files: old.files.filter((f) => !old.dead.includes(f.name)),
    dead: [],
    entries: old.entries.map((e) => ({ ...e, files: [...e.files], memory: [...e.memory] })),
    servers: [...old.servers],
  };
  const i = s.entries.findIndex((e) => e.id === id);
  const e = s.entries[i];
  const step: Step = { op, text: "", read: 0, written: 0, replayed: 0 };
  let chosen = id;

  if (op === "flush") {
    const name = `f${s.nextFile++}`;
    s.files.push({ name, cells: e.memory });
    e.files.push(name);
    step.written = size(e.memory);
    e.memory = [];
    step.text = `The memory was written out as ${name}, and the row now names it.`;
  } else if (op === "split") {
    // Halve by bytes, at the end of a row.
    const cells = [...inEntry(s, e), ...e.memory];
    const per = new Map<string, number>();
    for (const c of cells) per.set(c.row, (per.get(c.row) ?? 0) + c.bytes);
    const half = size(cells) / 2;
    let at = e.from;
    for (let sum = 0; at < e.to - 1 && sum < half; at++) sum += per.get(s.rows[at]) ?? 0;
    const left: Entry = { ...e, id: s.nextEntry++, to: at, files: [...e.files] };
    e.from = at;
    left.memory = e.memory.filter((c) => has(s, left, c));
    e.memory = e.memory.filter((c) => has(s, e, c));
    s.entries.splice(i, 0, left);
    chosen = left.id;
    step.text = `One row was split into two, and both name ${list(e.files)}.`;
  } else if (op === "crash") {
    const dead = e.server;
    s.servers = s.servers.filter((x) => x !== dead);
    const went = new Set<number>();
    const moved = s.entries.filter((x) => x.server === dead);
    for (const x of moved) {
      const load = (n: number) => s.entries.filter((y) => y.server === n).length;
      x.server = [...s.servers].sort((a, b) => load(a) - load(b) || a - b)[0];
      went.add(x.server);
      step.replayed += size(x.memory);
    }
    s.servers.push(s.nextServer++);
    const to = [...went].sort((a, b) => a - b);
    step.text = `Server ${dead} crashed. ${moved.length === 1 ? "Its tablet" : `Its ${moved.length} tablets`} moved to server${to.length > 1 ? "s" : ""} ${list(to)}.`;
  } else {
    const cells = inEntry(s, e);
    step.read = size(cells);
    step.written = step.read;
    const name = `f${s.nextFile++}`;
    const before = e.files;
    s.files.push({ name, cells });
    e.files = [name];
    s.dead = before.filter((f) => !s.entries.some((x) => x.files.includes(f)));
    const kept = before.filter((f) => !s.dead.includes(f));
    step.text = `The tablet's only file is now ${name}. ${kept.length ? `Another row still names ${list(kept)}.` : `No row names ${list(before)}, so ${before.length > 1 ? "they are" : "it is"} deleted.`}`;
  }
  return { store: s, step, chosen };
}

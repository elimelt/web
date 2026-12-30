// The guest's process records as recorded words of its memory, the reader's
// changes to them, and the accounts that the host and the guest give of them.

import recorded from "../../../../../../../content/systems/operating-systems/virtualization/introspection-experiments/words.json" with { type: "json" };
import runs from "../../../../../../../content/systems/operating-systems/virtualization/introspection-experiments/hide.json" with { type: "json" };

const FRAME = 0x000ffffffffff000n;
const LAST_4_BYTES = 0xffffffffn;
const words = new Map(Object.entries(recorded.words).map(([a, w]) => [BigInt(`0x${a}`), BigInt(`0x${w}`)]));
const run = runs[0];
const at = recorded.offset;
const cr3 = BigInt(recorded.cr3);

/** What the reader has changed: physical address to word. */
export type Edits = Map<bigint, bigint>;

const word = (pa: bigint, edits: Edits): bigint => {
  const w = edits.get(pa) ?? words.get(pa);
  if (w === undefined) throw new Error(`not recorded: ${pa.toString(16)}`);
  return w;
};

export function translate(va: bigint, edits: Edits = new Map()): bigint {
  let table = cr3 & FRAME & ~0x1000n;
  for (const shift of [48n, 39n, 30n, 21n, 12n]) {
    const entry = word(table + ((va >> shift) & 511n) * 8n, edits);
    if (!(entry & 1n)) throw new Error(`no page at ${va.toString(16)}`);
    if ((shift === 30n || shift === 21n) && entry & 0x80n) {
      const inside = (1n << shift) - 1n;
      return (entry & FRAME & ~inside) | (va & inside);
    }
    table = entry & FRAME;
  }
  return table | (va & 4095n);
}

const read = (va: bigint, edits: Edits): bigint => word(translate(va, edits), edits);
const field = (task: bigint, name: keyof typeof at, edits: Edits): bigint => read(task + BigInt(at[name]), edits);

const TASKS = new Map((run.processes as { pid: number; task: string }[]).map((p) => [p.pid, BigInt(p.task)]));
const INIT = BigInt(recorded.init_task);

export interface Walk {
  pids: number[];
  /** Whether the walk came home, or where it met a process for the second time. */
  again: number | null;
}

/** The host's walk, as in outside.py, but it stops when it meets a process again. */
export function hostWalk(edits: Edits): Walk {
  const head = INIT + BigInt(at.tasks);
  const pids: number[] = [];
  for (let link = read(head, edits); link !== head; link = read(link, edits)) {
    const pid = Number(field(link - BigInt(at.tasks), "pid", edits) & LAST_4_BYTES);
    if (pids.includes(pid)) return { pids, again: pid };
    pids.push(pid);
  }
  return { pids, again: null };
}

const slotVa = (n: number): bigint => BigInt(recorded.slots) + BigInt(8 * n);

function firstTask(pid: bigint, edits: Edits = new Map()): bigint {
  return read(pid + 56n, edits) - BigInt(at.pid_links) - 16n;
}

/** What the guest's ps lists: /proc goes through the pid table, slot by slot. */
export function guestPs(edits: Edits): number[] {
  const pids: number[] = [];
  for (let n = 0; n < 64; n++) {
    const pid = read(slotVa(n), edits);
    if (pid) pids.push(Number(field(firstTask(pid, edits), "pid", edits) & LAST_4_BYTES));
  }
  return pids;
}

/** How often each process's page table was the loaded one, over the three states of the live run. */
export const SAMPLES: Map<number, number> = new Map();
export let SAMPLED = 0;
for (const s of [run.untouched, run.unlinked, run.unnumbered]) {
  for (const [table, [n]] of Object.entries(s.tables) as [string, [number, unknown]][]) {
    const owner = (run.processes as { pid: number; table: number | null }[]).find((p) => p.table === Number(table))!;
    SAMPLES.set(owner.pid, (SAMPLES.get(owner.pid) ?? 0) + n);
    SAMPLED += n;
  }
}

/** The five places an arrow can start or land. The 43 processes before alpha move as one. */
export const PLACES = [
  { pid: 0, name: "start", first: 0, last: 0 },
  { pid: 1, name: "43 more", first: 1, last: 43 },
  { pid: 50, name: "alpha", first: 50, last: 50 },
  { pid: 51, name: "beta", first: 51, last: 51 },
  { pid: 52, name: "hidden", first: 52, last: 52 },
] as const;

export interface State {
  /** For each place, the place its arrow lands on. */
  aim: number[];
  /** Which of the slots 50, 51 and 52 are in use. */
  slots: boolean[];
}
export const UNTOUCHED: State = { aim: [1, 2, 3, 4, 0], slots: [true, true, true] };
/** Process 52 off the task list and out of the pid table: what the figure shows first. */
export const HIDDEN: State = { aim: [1, 2, 3, 0, 0], slots: [true, true, false] };

const linkOf = (pid: number): bigint => (pid ? TASKS.get(pid)! : INIT) + BigInt(at.tasks);

export function edits(state: State): Edits {
  const out: Edits = new Map();
  state.aim.forEach((to, from) => {
    const pa = translate(linkOf(PLACES[from].last));
    const value = linkOf(PLACES[to].first);
    if (words.get(pa) !== value) out.set(pa, value);
  });
  state.slots.forEach((used, i) => used || out.set(translate(slotVa(50 + i)), 0n));
  return out;
}

export interface Accounts {
  changed: number;
  host: Walk;
  ps: number[];
  /** Processes that ran and that the host's walk doesn't have. */
  missed: number[];
}

export function accounts(state: State): Accounts {
  const e = edits(state);
  const host = hostWalk(e);
  return { changed: e.size, host, ps: guestPs(e), missed: [50, 51, 52].filter((p) => !host.pids.includes(p)) };
}

/** "12304 110": where the five arrows land, then the three slots. */
export function parse(text: string): State {
  const m = /^([0-4]{5}) ([01]{3})$/.exec(text);
  if (!m) throw new Error(`unknown state ${text}`);
  return { aim: [...m[1]].map(Number), slots: [...m[2]].map((c) => c === "1") };
}

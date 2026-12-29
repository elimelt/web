// Peterson's lock on x86-TSO: two threads, each with a first-in-first-out
// store buffer that empties into memory whenever it likes. search() visits
// every state there is.

/** A fence after this store of this thread. */
export type Gap = "flag0" | "turn0" | "flag1" | "turn1";
export const GAPS: Gap[] = ["flag0", "turn0", "flag1", "turn1"];

/** Places in memory: flag[0], flag[1], turn. */
export type Memory = [number, number, number];
export type What = "store" | "arrive" | "load" | "fence" | "leave" | "";
export interface Step {
  thread: 0 | 1;
  what: What;
  place: number;
  value: number;
}
interface State {
  pc: [number, number];
  buffers: [[number, number][], [number, number][]];
  memory: Memory;
}

const INSIDE = 6;

export function search(fences: ReadonlySet<Gap>): { states: number; run: Step[] | null } {
  const first: State = { pc: [0, 0], buffers: [[], []], memory: [0, 0, 0] };
  const came = new Map<string, { back: string; step: Step } | null>([[JSON.stringify(first), null]]);
  const todo = [first];
  let bad = "";
  for (let i = 0; i < todo.length; i++) {
    const now = todo[i];
    const key = JSON.stringify(now);
    if (!bad && now.pc[0] === INSIDE && now.pc[1] === INSIDE) bad = key;
    const go = (thread: 0 | 1, what: What, place: number, value: number, change: (s: State) => void) => {
      const next: State = { pc: [...now.pc], buffers: [[...now.buffers[0]], [...now.buffers[1]]], memory: [...now.memory] };
      change(next);
      const id = JSON.stringify(next);
      if (came.has(id)) return;
      came.set(id, { back: key, step: { thread, what, place, value } });
      todo.push(next);
    };
    for (const t of [0, 1] as const) {
      const other = 1 - t;
      const buffer = now.buffers[t];
      const see = (place: number) => buffer.findLast(([p]) => p === place)?.[1] ?? now.memory[place];
      const at = (pc: number) => (s: State) => void (s.pc[t] = pc);
      const store = (place: number, value: number, pc: number) =>
        go(t, "store", place, value, (s) => {
          s.pc[t] = pc;
          s.buffers[t].push([place, value]);
        });
      if (buffer.length) {
        const [place, value] = buffer[0];
        go(t, "arrive", place, value, (s) => {
          s.buffers[t].shift();
          s.memory[place] = value;
        });
      }
      const pc = now.pc[t];
      if (pc === 0) store(t, 1, 1);
      else if (pc === 2) store(2, other, 3);
      else if (pc === 1 || pc === 3) {
        const fence = fences.has(GAPS[t * 2 + (pc >> 1)]);
        if (!fence || !buffer.length) go(t, fence ? "fence" : "", 0, 0, at(pc + 1));
      } else if (pc === 4) go(t, "load", other, see(other), at(see(other) ? 5 : INSIDE));
      else if (pc === 5) go(t, "load", 2, see(2), at(see(2) === other ? 4 : INSIDE));
      else if (pc === INSIDE) go(t, "leave", 0, 0, at(7));
      else if (pc === 7) store(t, 0, 8);
    }
  }
  if (!bad) return { states: came.size, run: null };
  const run: Step[] = [];
  for (let from = came.get(bad); from; from = came.get(from.back)) run.unshift(from.step);
  return { states: came.size, run: run.filter((s) => s.what) };
}

export interface Row {
  thread: 0 | 1;
  place: number;
  value: number;
  /** now: a store that reaches memory at once. waits, arrives: one that doesn't. */
  kind: "now" | "waits" | "arrives" | "looks" | "enters";
  memory: Memory;
}

/** The run as rows to read: a store and its arrival are one row if nothing comes between. */
export function rows(run: Step[]): Row[] {
  const memory: Memory = [0, 0, 0];
  const out: Row[] = [];
  const steps = run.filter((s) => s.what !== "fence");
  steps.forEach((s, i) => {
    const next = steps[i + 1];
    const add = (kind: Row["kind"]) => out.push({ thread: s.thread, place: s.place, value: s.value, kind, memory: [...memory] });
    if (s.what === "store") {
      const atOnce = next?.what === "arrive" && next.thread === s.thread && next.place === s.place && next.value === s.value;
      if (atOnce) memory[s.place] = s.value;
      add(atOnce ? "now" : "waits");
    } else if (s.what === "arrive") {
      const last = out.at(-1);
      if (last?.kind === "now" && last.thread === s.thread && last.place === s.place && last.value === s.value && i > 0 && steps[i - 1].what === "store") return;
      memory[s.place] = s.value;
      add("arrives");
    } else if (s.what === "load") {
      const enters = s.place === 2 ? s.value === s.thread : s.value === 0;
      add(enters ? "enters" : "looks");
    }
  });
  return out;
}

export function parse(text: string): Set<Gap> {
  return new Set(GAPS.filter((g) => text.split("+").includes(g)));
}

// The five steps of an unmap in the order the reader chose, run on core 0
// against a thread on core 1 that keeps using the address. search() tries
// every interleaving, so "safe" means that none of them goes wrong.

export const STEPS = ["clear", "flush", "send", "wait", "free"] as const;
export type Step = (typeof STEPS)[number];

/** What is true after an event. */
export interface State {
  /** Steps core 0 has finished. */
  done: number;
  /** The page table entry is present. */
  entry: boolean;
  /** Core 0 and core 1 hold a copy of the entry in their TLBs. */
  copy0: boolean;
  copy1: boolean;
  /** The frame has been given to someone else. */
  reused: boolean;
  /** Core 1 has an interrupt it hasn't taken yet. */
  pending: boolean;
}

export type Act = Step | "answer" | "reload" | "use";
export interface Event {
  core: 0 | 1;
  act: Act;
  after: State;
}

export interface Verdict {
  safe: boolean;
  /** The shortest run that goes wrong, or for a safe order a run that uses the old copies as long as it can. */
  run: Event[];
}

export const START: State = { done: 0, entry: true, copy0: true, copy1: true, reused: false, pending: false };

/** Everything that can happen next. Core 1 comes first, so that of two equally short bad runs its own is shown. */
export function next(s: State, order: readonly Step[]): Event[] {
  const out: Event[] = [];
  const add = (core: 0 | 1, act: Act, change: Partial<State>) => out.push({ core, act, after: { ...s, ...change } });
  if (s.pending) add(1, "answer", { copy1: false, pending: false });
  if (s.entry && !s.copy1) add(1, "reload", { copy1: true });
  const step = order[s.done];
  const done = s.done + 1;
  if (step === "clear") add(0, step, { done, entry: false });
  if (step === "flush") add(0, step, { done, copy0: false });
  if (step === "send") add(0, step, { done, pending: true });
  if (step === "wait" && !s.pending) add(0, step, { done });
  if (step === "free") add(0, step, { done, reused: true });
  if (s.entry && !s.copy0) add(0, "reload", { copy0: true });
  return out;
}

/** The core that can reach the frame now that it has a new owner, if there is one. */
export function culprit(s: State): 0 | 1 | null {
  if (!s.reused) return null;
  if (s.copy1 || s.entry) return 1;
  return s.copy0 ? 0 : null;
}

const key = (s: State) => `${s.done}${+s.entry}${+s.copy0}${+s.copy1}${+s.reused}${+s.pending}`;

export function check(order: readonly Step[]): Verdict {
  const seen = new Set([key(START)]);
  const queue: { state: State; run: Event[] }[] = [{ state: START, run: [] }];
  for (const { state, run } of queue) {
    const core = culprit(state);
    if (core !== null) return { safe: false, run: [...run, { core, act: "use", after: state }] };
    for (const e of next(state, order)) {
      if (seen.has(key(e.after))) continue;
      seen.add(key(e.after));
      queue.push({ state: e.after, run: [...run, e] });
    }
  }
  return { safe: true, run: longest(order) };
}

/** Core 1 writes through its old copy until the last moment before it answers. */
function longest(order: readonly Step[]): Event[] {
  const run: Event[] = [];
  let s = START;
  while (s.done < order.length) {
    const all = next(s, order);
    const step = all.find((e) => e.core === 0 && e.act !== "reload");
    const e = step ?? all.find((x) => x.act === "answer")!;
    if (e.act === "answer") run.push({ core: 1, act: "use", after: s });
    run.push(e);
    s = e.after;
  }
  return run;
}

/** Why a failing run was possible, from the run itself. */
export type Cause = "entry left" | "reloaded" | "never told" | "not answered" | "own copy";
export function cause(run: Event[]): Cause {
  const last = run[run.length - 1];
  const s = last.after;
  const reloaded = run.some((e) => e.core === last.core && e.act === "reload");
  if (last.core === 1 && !s.copy1) return "entry left";
  if (reloaded) return "reloaded";
  if (last.core === 0) return "own copy";
  return s.pending ? "not answered" : "never told";
}

export function permutations<T>(xs: readonly T[]): T[][] {
  if (xs.length < 2) return [[...xs]];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]));
}

export function move<T>(order: readonly T[], item: T, to: number): T[] {
  const rest = order.filter((x) => x !== item);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, item);
  return rest;
}

/** Where the page starts: the frame goes before core 1 has heard anything. */
export const FIRST: Step[] = ["clear", "flush", "free", "send", "wait"];

// A queue with room for one item, a producer with two items to put and two consumers that each take one.
// One move: one thread runs, line by line, until it falls asleep or gives up the lock. Nothing smaller is
// needed, because under the lock no other thread can touch the queue (model.test.ts checks that by running
// every order of single lines as well).

export const THREADS = ["P", "C1", "C2"] as const;
export type Thread = (typeof THREADS)[number];
export type Fn = "put" | "take";
export type Version = "if" | "while" | "split" | "bell" | "broadcast";
type Bell = "added" | "removed" | "changed";

interface Line {
  text: string;
  op: "enter" | "lock" | "if" | "while" | "wait" | "sleep" | "again" | "store" | "load" | "signal" | "broadcast" | "unlock" | "end";
  bell?: Bell;
  /** Where a test goes when it needn't wait, and where "}" goes back to. */
  to?: number;
}
export interface Program {
  put: Line[];
  take: Line[];
}

export const MAX = 1;

export function program(v: Version): Program {
  const one = v === "bell" || v === "broadcast";
  const added: Bell = one ? "changed" : "added";
  const removed: Bell = one ? "changed" : "removed";
  const ring = v === "broadcast" ? "broadcast" : "signal";
  const word = v === "if" ? "if" : "while";
  const wait: Line[] =
    v === "split"
      ? [
          { text: "  while (nextEmpty == front) {", op: "while", to: 7 },
          { text: "    pthread_mutex_unlock(&m);", op: "unlock" },
          { text: "    sleep_until(&added);", op: "sleep", bell: "added" },
          { text: "    pthread_mutex_lock(&m);", op: "lock" },
          { text: "  }", op: "again", to: 2 },
        ]
      : [
          { text: `  ${word} (nextEmpty == front)`, op: word, to: 4 },
          { text: `    pthread_cond_wait(&${added}, &m);`, op: "wait", bell: added },
        ];
  return {
    put: [
      { text: "void put(int item) {", op: "enter" },
      { text: "  pthread_mutex_lock(&m);", op: "lock" },
      { text: "  while (nextEmpty - front == MAX)", op: "while", to: 4 },
      { text: `    pthread_cond_wait(&${removed}, &m);`, op: "wait", bell: removed },
      { text: "  items[nextEmpty++ % MAX] = item;", op: "store" },
      { text: `  pthread_cond_${ring}(&${added});`, op: ring, bell: added },
      { text: "  pthread_mutex_unlock(&m);", op: "unlock" },
      { text: "}", op: "end" },
    ],
    take: [
      { text: "int take(void) {", op: "enter" },
      { text: "  pthread_mutex_lock(&m);", op: "lock" },
      ...wait,
      { text: "  int item = items[front++ % MAX];", op: "load" },
      { text: `  pthread_cond_${ring}(&${removed});`, op: ring, bell: removed },
      { text: "  pthread_mutex_unlock(&m);", op: "unlock" },
      { text: "  return item;", op: "end" },
      { text: "}", op: "end" },
    ],
  };
}

export interface Runner {
  pc: number;
  state: "ready" | "asleep" | "done";
  /** Items still to put, or items taken. */
  items: number[];
}
export interface State {
  front: number;
  nextEmpty: number;
  slot: number;
  /** Who sleeps on what, longest first. */
  asleep: { who: Thread; bell: Bell }[];
  t: Record<Thread, Runner>;
}
export interface Move {
  who: Thread;
  after: State;
  /** Lines it ran, in the order it ran them. */
  ran: number[];
  did: "sleeps" | "unlocks" | "puts" | "takes";
  item: number;
  woke: Thread[];
  /** It found nothing to take (or no room) on the way to sleep. */
  looked: boolean;
  /** The item it took was somebody else's already. */
  wrong: boolean;
}

export const fn = (who: Thread): Fn => (who === "P" ? "put" : "take");

export const start = (): State => ({
  front: 0,
  nextEmpty: 0,
  slot: 0,
  asleep: [],
  t: { P: { pc: 0, state: "ready", items: [1, 2] }, C1: { pc: 0, state: "ready", items: [] }, C2: { pc: 0, state: "ready", items: [] } },
});

export const count = (s: State): number => s.nextEmpty - s.front;
export const canRun = (s: State, who: Thread): boolean => s.t[who].state === "ready";

export function run(v: Version, before: State, who: Thread): Move {
  const s: State = structuredClone(before);
  const me = s.t[who];
  const lines = program(v)[fn(who)];
  const move: Move = { who, after: s, ran: [], did: "unlocks", item: 0, woke: [], looked: false, wrong: false };
  if (me.state !== "ready") throw new Error(`${who} can't run`);
  // A thread that was woken inside wait stands on that line and has the lock to take first.
  if (lines[me.pc].op === "wait") {
    move.ran.push(me.pc);
    const test = lines[me.pc - 1];
    me.pc = test.op === "while" ? me.pc - 1 : me.pc + 1;
  }
  for (;;) {
    const line = lines[me.pc];
    move.ran.push(me.pc);
    if (line.op === "if" || line.op === "while") {
      const mustWait = who === "P" ? count(s) === MAX : count(s) === 0;
      if (mustWait) move.looked = true;
      me.pc = mustWait ? me.pc + 1 : line.to!;
      continue;
    }
    if (line.op === "wait" || line.op === "sleep") {
      me.state = "asleep";
      s.asleep.push({ who, bell: line.bell! });
      move.did = "sleeps";
      return move;
    }
    if (line.op === "again") {
      me.pc = line.to!;
      continue;
    }
    if (line.op === "store") {
      move.item = s.slot = me.items.shift()!;
      s.nextEmpty++;
      move.did = "puts";
    }
    if (line.op === "load") {
      move.wrong = count(s) <= 0;
      move.item = s.slot;
      me.items.push(s.slot);
      s.front++;
      move.did = "takes";
    }
    if (line.op === "signal" || line.op === "broadcast") {
      const heard = s.asleep.filter((a) => a.bell === line.bell).slice(0, line.op === "signal" ? 1 : undefined);
      s.asleep = s.asleep.filter((a) => !heard.includes(a));
      for (const { who: w } of heard) {
        s.t[w].state = "ready";
        // Out of sleep_until, a thread goes on to the next line. Inside wait it still needs the lock.
        if (program(v)[fn(w)][s.t[w].pc].op === "sleep") s.t[w].pc++;
        move.woke.push(w);
      }
    }
    if (line.op === "unlock" && move.did === "unlocks") {
      me.pc++;
      return move;
    }
    if (me.pc === lines.length - 1) {
      const more = who === "P" && me.items.length > 0;
      me.pc = 0;
      me.state = more ? "ready" : "done";
      return move;
    }
    me.pc++;
  }
}

export type End = "wrong" | "stuck" | "well" | null;

export function ending(s: State, last?: Move): End {
  if (last?.wrong) return "wrong";
  if (THREADS.some((w) => canRun(s, w))) return null;
  return THREADS.every((w) => s.t[w].state === "done") ? "well" : "stuck";
}

/** Plays every order to its end: how many there are, how many end badly, and a shortest bad one. */
export function every(v: Version): { orders: number; bad: number; shortest: Thread[] | null } {
  let orders = 0;
  let bad = 0;
  let shortest: Thread[] | null = null;
  const go = (s: State, path: Thread[], last?: Move) => {
    const end = ending(s, last);
    if (end) {
      orders++;
      if (end === "well") return;
      bad++;
      if (!shortest || path.length < shortest.length) shortest = path;
      return;
    }
    for (const w of THREADS) {
      if (!canRun(s, w)) continue;
      const m = run(v, s, w);
      go(m.after, [...path, w], m);
    }
  };
  go(start(), []);
  return { orders, bad, shortest };
}

export function play(v: Version, who: Thread[]): Move[] {
  const moves: Move[] = [];
  let s = start();
  for (const w of who) {
    const m = run(v, s, w);
    moves.push(m);
    s = m.after;
  }
  return moves;
}

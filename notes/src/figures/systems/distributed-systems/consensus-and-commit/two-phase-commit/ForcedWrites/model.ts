// Two-phase commit with one coordinator and two participants, Reno (0) and
// Elko (1), and a switch for every kind of log record: forced (its writer
// waits for the disk) or not (a crash may lose it). search() explores every
// order of deliveries, crashes, restarts, timeouts and late disk writes, with
// at most two crashes (or as many as asked for, up to three), breadth first, so the run it returns is a shortest one
// in which the move is committed somewhere and aborted somewhere else.
//
// The page ships only the answers, in verdicts.json, written by build.ts.
// two-phase-commit-experiments/waits_check.py is a second search, written
// separately, and the tests compare the two on all 128 settings.

export const RECORDS = ["list", "yes", "commitC", "abortC", "commitP", "abortP"] as const;
export type Rec = (typeof RECORDS)[number];
export type Outcome = "commit" | "abort";
export interface Setting {
  forced: ReadonlySet<Rec>;
  /** What the coordinator answers about a move it has no record of. */
  unknown: Outcome;
}

/** "abort:010110", one digit per record in the order of RECORDS. */
export const keyOf = (s: Setting): string => `${s.unknown}:${RECORDS.map((r) => (s.forced.has(r) ? 1 : 0)).join("")}`;
export const settingOf = (key: string): Setting => {
  const [unknown, bits] = key.split(":");
  return { unknown: unknown as Outcome, forced: new Set(RECORDS.filter((_, i) => bits[i] === "1")) };
};
export const allSettings = (): Setting[] => (["abort", "commit"] as const).flatMap((u) => Array.from({ length: 64 }, (_, i) => settingOf(`${u}:${i.toString(2).padStart(6, "0")}`)));

/** Forced writes when both vote yes, and when Elko votes no. */
export function cost({ forced: f }: Setting): { commit: number; abort: number } {
  const n = (r: Rec, k = 1) => (f.has(r) ? k : 0);
  return { commit: n("list") + n("yes", 2) + n("commitC") + n("commitP", 2), abort: n("list") + n("yes") + n("abortC") + n("abortP") };
}

// Roles of the coordinator and of a participant.
const IDLE = 0, VOTING = 1, COMMITTING = 2, ABORTING = 3, FORGOT = 4, DOWN = 5;
const WORKING = 0, PREPARED = 1, COMMITTED = 2, ABORTED = 3;
// Bits of the two logs.
const L_LIST = 1, L_COMMIT = 2, L_ABORT = 4, L_END = 8, L_YES = 1;
// Messages; the bit is the kind plus the participant.
const M_PREPARE = 0, M_COMMIT = 2, M_ABORT = 4, M_YES = 6, M_NO = 8, M_ACK = 10, M_ASK = 12;

interface State {
  role: number; log: number; buf: number; votes: number; acks: number;
  p: [number, number]; plog: [number, number]; pbuf: [number, number];
  net: number; crashes: number; said: number;
}

/** One step of a run, for the sentence that tells it. */
export interface Step {
  /** Who: C, 0 or 1. */
  who: "C" | 0 | 1;
  what: "start" | "yes" | "no" | "commit" | "abort" | "timeout" | "again" | "forget" | "crash" | "restart" | "tell" | "presume" | "flush" | "ask" | "quiet";
  /** For a crash: whether records were lost. For a restart: the role it woke in. */
  note?: number;
}

const SAID = { commit: 1, abort: 2 };

/** plain: leave out timeouts, and questions that a known decision will answer. */
function* steps(s: State, { forced, unknown }: Setting, plain: boolean, most: number): Generator<[State, Step]> {
  const copy = (): State => ({ ...s, p: [...s.p], plog: [...s.plog], pbuf: [...s.pbuf] });
  const cWrite = (t: State, bit: number, force: boolean) => {
    t.buf |= bit;
    if (force) { t.log |= t.buf; t.buf = 0; }
  };
  const pWrite = (t: State, i: 0 | 1, bit: number, force: boolean) => {
    t.pbuf[i] |= bit;
    if (force) { t.plog[i] |= t.pbuf[i]; t.pbuf[i] = 0; }
  };
  const announce = (t: State, o: Outcome) => {
    t.role = o === "commit" ? COMMITTING : ABORTING;
    t.acks = 0;
    t.said |= SAID[o];
    t.net |= 3 << (o === "commit" ? M_COMMIT : M_ABORT);
  };
  const decide = (t: State, o: Outcome) => {
    cWrite(t, o === "commit" ? L_COMMIT : L_ABORT, forced.has(`${o}C`));
    announce(t, o);
  };

  // Messages first, so that among equally short runs the plain ones win.
  for (const i of [0, 1] as const) {
    const has = (m: number) => s.net & (1 << (m + i));
    const take = (m: number) => {
      const t = copy();
      t.net &= ~(1 << (m + i));
      return t;
    };
    if (s.p[i] !== DOWN) {
      if (has(M_PREPARE)) {
        if (s.p[i] === WORKING) {
          let t = take(M_PREPARE);
          pWrite(t, i, L_YES, forced.has("yes"));
          t.p[i] = PREPARED;
          t.net |= 1 << (M_YES + i);
          yield [t, { who: i, what: "yes" }];
          t = take(M_PREPARE);
          t.p[i] = ABORTED;
          t.said |= SAID.abort;
          t.net |= 1 << (M_NO + i);
          yield [t, { who: i, what: "no" }];
        } else {
          const t = take(M_PREPARE);
          if (s.p[i] === ABORTED) t.net |= 1 << (M_NO + i);
          yield [t, { who: i, what: "quiet" }];
        }
      }
      for (const o of ["commit", "abort"] as const) {
        const m = o === "commit" ? M_COMMIT : M_ABORT;
        if (!has(m)) continue;
        const t = take(m);
        let what: Step["what"] = "quiet";
        if (s.p[i] === PREPARED) {
          pWrite(t, i, o === "commit" ? L_COMMIT : L_ABORT, forced.has(`${o}P`));
          t.p[i] = o === "commit" ? COMMITTED : ABORTED;
          t.said |= SAID[o];
          what = o;
        } else if (s.p[i] === WORKING) {
          t.p[i] = ABORTED;
          t.said |= SAID.abort;
          what = "abort";
        }
        t.net |= 1 << (M_ACK + i);
        yield [t, { who: i, what }];
      }
    }
    if (s.role !== DOWN) {
      if (has(M_YES)) {
        const t = take(M_YES);
        if (s.role === VOTING && (t.votes |= 1 << i) === 3) {
          decide(t, "commit");
          yield [t, { who: "C", what: "commit" }];
        } else yield [t, { who: "C", what: "quiet" }];
      }
      if (has(M_NO)) {
        const t = take(M_NO);
        if (s.role === VOTING) decide(t, "abort");
        yield [t, { who: "C", what: s.role === VOTING ? "abort" : "quiet" }];
      }
      if (has(M_ACK)) {
        const t = take(M_ACK);
        const waiting = s.role === COMMITTING || s.role === ABORTING;
        if (waiting && (t.acks |= 1 << i) === 3) {
          cWrite(t, L_END, false);
          t.role = FORGOT;
          yield [t, { who: "C", what: "forget" }];
        } else yield [t, { who: "C", what: "quiet" }];
      }
      if (has(M_ASK)) {
        const t = take(M_ASK);
        if (s.role === VOTING || s.role === IDLE) yield [t, { who: "C", what: "quiet" }];
        else {
          const known = s.role !== FORGOT;
          const o: Outcome = known ? (s.role === COMMITTING ? "commit" : "abort") : unknown;
          t.net |= 1 << ((o === "commit" ? M_COMMIT : M_ABORT) + i);
          yield [t, { who: "C", what: known ? "tell" : "presume", note: SAID[o] }];
        }
      }
    }
  }
  // Time passes, machines fail and come back. Elko goes first.
  if (s.role === IDLE) {
    const t = copy();
    cWrite(t, L_LIST, forced.has("list"));
    t.role = VOTING;
    t.net |= 3 << M_PREPARE;
    yield [t, { who: "C", what: "start" }];
  }
  for (const i of [1, 0] as const) {
    if (s.p[i] === PREPARED && (!plain || s.role === FORGOT) && !(s.net & (1 << (M_ASK + i)))) {
      const t = copy();
      t.net |= 1 << (M_ASK + i);
      yield [t, { who: i, what: "ask" }];
    }
    if (s.p[i] !== DOWN && s.crashes < most) {
      const t = copy();
      t.p[i] = DOWN;
      t.pbuf[i] = 0;
      t.crashes++;
      // Without its yes on disk, its part of the work is gone for good.
      if (!(s.plog[i] & L_YES)) t.said |= SAID.abort;
      yield [t, { who: i, what: "crash", note: s.pbuf[i] }];
    }
    if (s.p[i] === DOWN) {
      const t = copy();
      const log = s.plog[i];
      t.p[i] = log & L_COMMIT ? COMMITTED : log & L_ABORT ? ABORTED : log & L_YES ? PREPARED : ABORTED;
      yield [t, { who: i, what: "restart", note: t.p[i] }];
    }
    if (s.pbuf[i]) {
      const t = copy();
      pWrite(t, i, 0, true);
      yield [t, { who: i, what: "flush" }];
    }
  }
  if (s.role === VOTING && !plain) {
    const t = copy();
    decide(t, "abort");
    yield [t, { who: "C", what: "timeout" }];
  }
  if (s.role !== DOWN && s.role !== IDLE && s.crashes < most) {
    const t = copy();
    Object.assign(t, { role: DOWN, buf: 0, votes: 0, acks: 0, crashes: s.crashes + 1 });
    yield [t, { who: "C", what: "crash", note: s.buf }];
  }
  if (s.role === DOWN) {
    const t = copy();
    if (s.log & L_END) t.role = FORGOT;
    else if (s.log & L_COMMIT) announce(t, "commit");
    else if (s.log & L_ABORT) announce(t, "abort");
    else if (s.log & L_LIST) decide(t, "abort");
    else t.role = FORGOT;
    yield [t, { who: "C", what: "restart", note: t.role }];
  }
  if (s.buf && s.role !== DOWN) {
    const t = copy();
    cWrite(t, 0, true);
    yield [t, { who: "C", what: "flush" }];
  }
}

const pack = (s: State): number => {
  const hi = s.role | (s.log << 3) | (s.buf << 7) | (s.votes << 11) | (s.acks << 13) | (s.crashes << 15) | (s.said << 17);
  const mid = s.p[0] | (s.p[1] << 3) | (s.plog[0] << 6) | (s.plog[1] << 9) | (s.pbuf[0] << 12) | (s.pbuf[1] << 15);
  return (hi * 2 ** 18 + mid) * 2 ** 14 + s.net;
};

export function search(setting: Setting, plain = false, crashes = 2): { run: Step[] | null; states: number } {
  const first: State = { role: IDLE, log: 0, buf: 0, votes: 0, acks: 0, p: [WORKING, WORKING], plog: [0, 0], pbuf: [0, 0], net: 0, crashes: 0, said: 0 };
  const seen = new Set([pack(first)]);
  const queue: { s: State; from: number; step: Step | null }[] = [{ s: first, from: -1, step: null }];
  for (let at = 0; at < queue.length; at++) {
    for (const [t, step] of steps(queue[at].s, setting, plain, crashes)) {
      if (t.said === 3) {
        const run = [step];
        for (let i = at; queue[i].step; i = queue[i].from) run.unshift(queue[i].step!);
        return { run, states: seen.size };
      }
      const k = pack(t);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ s: t, from: at, step });
    }
  }
  return { run: null, states: seen.size };
}

const NAME = ["Reno", "Elko"];
const word = (o: number | undefined): string => (o === SAID.commit ? "commit" : "abort");

/** The run as short sentences. The last one is where the two sides part. */
export function tell(run: Step[]): string[] {
  const out: string[] = [];
  let voted = 0;
  let done: Partial<Record<0 | 1, string>> = {};
  let forgot = false;
  for (const { who, what, note = 0 } of run) {
    const n = who === "C" ? "The coordinator" : NAME[who];
    if (what === "yes") {
      voted++;
      if (voted === 2) out[out.length - 1] = "Both vote yes.";
      else out.push(`${n} votes yes.`);
    } else if (what === "no") out.push(`${n} votes no and rolls back.`);
    else if (who === "C" && what === "commit") out.push("The coordinator decides to commit and tells the customer.");
    else if (who === "C" && what === "abort") out.push("The coordinator decides to abort.");
    else if (what === "timeout") out.push("The coordinator times out waiting for votes and decides to abort.");
    else if (what === "commit" || what === "abort") {
      out.push(`${n} ${what === "commit" ? "commits" : "rolls back"}.`);
      if (who !== "C") done[who] = what;
    } else if (what === "forget") {
      forgot = true;
      out.push("Both have acknowledged, and the coordinator deletes its record of the move.");
    } else if (what === "crash" && who === "C") out.push(note ? `The coordinator crashes before its ${note & L_COMMIT ? "commit" : note & L_ABORT ? "abort" : "list"} is on disk.` : "The coordinator crashes.");
    else if (what === "crash" && who !== "C") {
      if (!note) out.push(`${n} crashes.`);
      else if (done[who]) out.push(`${n} crashes before its ${done[who]} is on disk.`);
      else out.push(`${n} crashes before its yes is on disk, so its half is lost.`);
    } else if (what === "restart" && who === "C") {
      out.push(note === COMMITTING ? "It restarts, finds the commit, and sends it again." : note === ABORTING ? "It restarts, finds no decision, and aborts." : "It restarts with no record of the move.");
      if (note === FORGOT) forgot = true;
    } else if (what === "restart") out.push(note === PREPARED ? "It restarts and finds only its yes." : "It restarts.");
    else if (what === "ask") out.push(`${n} asks what was decided.`);
    else if (what === "presume") out.push(`${forgot ? "With no record, the" : "The"} coordinator answers ${word(note)}.`);
    else if (what === "tell") out.push(`The coordinator answers ${word(note)}.`);
  }
  return out;
}

export interface Loss {
  rec: Rec;
  who: "C" | 0 | 1;
}

/** The record whose loss starts the trouble: the one the last crash took. */
export function lost(run: Step[]): Loss | null {
  let found: Loss | null = null;
  const last: Partial<Record<"C" | 0 | 1, Rec>> = { C: "list" };
  for (const { who, what, note } of run) {
    if (what === "yes") last[who] = "yes";
    if (what === "commit" || what === "abort") last[who] = `${what}${who === "C" ? "C" : "P"}`;
    if (what === "crash" && note) {
      const rec = last[who];
      found = rec ? { rec, who } : null;
    }
  }
  return found;
}

export interface Verdict {
  safe: boolean;
  /** States seen by the search that found nothing, or before it found a run. */
  states: number;
  story?: string[];
  lost?: Loss;
}

export function judge(setting: Setting): Verdict {
  const all = search(setting);
  if (!all.run) return { safe: true, states: all.states };
  // The same trouble in its plainest telling.
  const run = search(setting, true).run ?? all.run;
  return { safe: false, states: all.states, story: tell(run), lost: lost(run) ?? undefined };
}

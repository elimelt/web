// One payment sent up to three times to one of five servers, with a chosen
// fault at each send. Each server is the Python file of the same number in
// content/<path>-experiments/servers, one generator step per line it runs.
// The test compares every schedule with a run of the real files.

export const SENDS = 3;
export const START = 100;
export const AMOUNT = 30;

export type Kind = "begin" | "check" | "pay" | "note" | "commit" | "return";
/** ok, or the message lost, or the step before which the server dies. */
export type Fault = "ok" | "request" | "reply" | `crash:${Kind}`;

export interface Step {
  kind: Kind;
  /** Line of the server's file. */
  line: number;
  text: string;
}
export interface Attempt {
  fault: Fault;
  /** Steps that ran; a crash comes before the one that would have been next. */
  steps: Step[];
  /** What the server lost when it died. */
  lost: string;
  /** Balance on disk afterwards. */
  balance: number;
}
export interface Run {
  attempts: Attempt[];
  /** What the client's call returned, or null if it gave up. */
  reply: number | null;
  balance: number;
}

interface Machine {
  ana: number;
  /** The saved reply on disk and in memory. */
  disk: number | null;
  memory: number | null;
}
type Server = (m: Machine) => Generator<Step, number>;

const check = (line: number, where: string, seen: boolean): Step => ({ kind: "check", line, text: `7f in ${where}? ${seen ? "yes" : "no"}` });
const pay = (line: number, from: number): Step => ({ kind: "pay", line, text: `ana: ${from} → ${from - AMOUNT}` });
const note = (line: number, where: string, value: number): Step => ({ kind: "note", line, text: `${where}[7f] = ${value}` });
const give = (line: number, value: number): Step => ({ kind: "return", line, text: `return ${value}` });

const everyCopy: Server = function* (m) {
  yield pay(2, m.ana);
  m.ana -= AMOUNT;
  yield give(3, m.ana);
  return m.ana;
};
const inMemory: Server = function* (m) {
  yield check(4, "done", m.memory !== null);
  if (m.memory === null) {
    yield pay(5, m.ana);
    m.ana -= AMOUNT;
    yield note(6, "done", m.ana);
    m.memory = m.ana;
  }
  yield give(7, m.memory);
  return m.memory;
};
const payThenNote: Server = function* (m) {
  yield check(2, "disk", m.disk !== null);
  if (m.disk === null) {
    yield pay(3, m.ana);
    m.ana -= AMOUNT;
    yield note(4, "disk", m.ana);
    m.disk = m.ana;
  }
  yield give(5, m.disk);
  return m.disk;
};
const noteThenPay: Server = function* (m) {
  yield check(2, "disk", m.disk !== null);
  if (m.disk === null) {
    yield note(3, "disk", m.ana - AMOUNT);
    m.disk = m.ana - AMOUNT;
    yield pay(4, m.ana);
    m.ana -= AMOUNT;
  }
  yield give(5, m.disk);
  return m.disk;
};
const together: Server = function* (m) {
  yield { kind: "begin", line: 2, text: "begin" };
  yield check(3, "disk", m.disk !== null);
  let { ana, disk } = m;
  if (disk === null) {
    yield pay(4, ana);
    ana -= AMOUNT;
    yield note(5, "disk", ana);
    disk = ana;
  }
  yield { kind: "commit", line: 2, text: "commit" };
  Object.assign(m, { ana, disk });
  yield give(6, disk);
  return disk;
};

export const SERVERS: { name: string; run: Server }[] = [
  { name: "Pay every time", run: everyCopy },
  { name: "Record in memory", run: inMemory },
  { name: "Pay, then record", run: payThenNote },
  { name: "Record, then pay", run: noteThenPay },
  { name: "One transaction", run: together },
];

/** Plays the call. Faults that can't happen are dropped, and an ok ends it. */
export function play(server: number, faults: readonly Fault[]): Run {
  const m: Machine = { ana: START, disk: null, memory: null };
  const attempts: Attempt[] = [];
  for (let send = 0; send < SENDS; send++) {
    let fault = faults[send] ?? "ok";
    const steps: Step[] = [];
    let lost = "";
    let result = 0;
    if (fault !== "request") {
      const before = { ...m };
      const work = SERVERS[server].run(m);
      let crashed = false;
      for (let next = work.next(); ; next = work.next()) {
        if (next.done) {
          result = next.value;
          break;
        }
        if (fault === `crash:${next.value.kind}`) {
          crashed = true;
          if (m.memory !== null) lost = "done = {}";
          if (steps.some((s) => s.kind === "begin") && m.ana === before.ana && steps.some((s) => s.kind === "pay") && next.value.kind !== "return") lost = "undone";
          m.memory = null;
          break;
        }
        steps.push(next.value);
      }
      if (fault.startsWith("crash") && !crashed) fault = "ok";
    }
    attempts.push({ fault, steps, lost, balance: m.ana });
    if (fault === "ok") return { attempts, reply: result, balance: m.ana };
  }
  return { attempts, reply: null, balance: m.ana };
}

/** The nearest fault another server can have, so one failure can be tried on all of them. */
export function carry(faults: readonly Fault[], to: number): Fault[] {
  const out: Fault[] = [];
  const near: Record<string, Kind[]> = {
    begin: ["begin", "check", "pay"],
    check: ["check", "pay"],
    pay: ["pay", "return"],
    note: ["note", "return"],
    commit: ["commit", "return"],
    return: ["return"],
  };
  for (const fault of faults) {
    let next = fault;
    if (fault.startsWith("crash:")) {
      const kinds = near[fault.slice(6)];
      const found = kinds.find((k) => play(to, [...out, `crash:${k}`]).attempts[out.length]?.fault === `crash:${k}`);
      if (found) next = `crash:${found}`;
    }
    out.push(next);
  }
  return out;
}

export type Verdict = "once" | "twice" | "false" | "unsure-paid" | "unsure-not" | "unsure-twice";
export function judge(r: Run): Verdict {
  const times = (START - r.balance) / AMOUNT;
  if (r.reply === null) return times > 1 ? "unsure-twice" : times === 1 ? "unsure-paid" : "unsure-not";
  return times > 1 ? "twice" : times === 1 ? "once" : "false";
}
export const broken = (v: Verdict): boolean => v === "twice" || v === "false" || v === "unsure-twice";

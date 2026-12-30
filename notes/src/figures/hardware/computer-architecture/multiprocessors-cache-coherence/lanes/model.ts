// One cache line, two cores, one access at a time. Which accesses leave the
// core, and what permission each cache holds afterwards.

export type State = "I" | "S" | "E" | "M";
export type Op = "load" | "store";
export interface Access { core: 0 | 1; op: Op }
export type Trace = (Access | null)[];

export interface Step {
  /** Permission of core 0 and core 1 after the access. */
  states: [State, State];
  /** What it waited for: nothing, the home alone, the other core's data, or only the permission. */
  wait: "." | "m" | "c" | "p";
  /** The wait includes the other core giving something up. */
  other: boolean;
  why: string;
}

export const BEATS = 8;

export function step([a, b]: [State, State], { core, op }: Access, withE: boolean): Step {
  const mine = core ? b : a;
  const theirs = core ? a : b;
  const me = `Core ${core}`;
  const you = `core ${1 - core}`;
  const after = (m: State, t: State): [State, State] => (core ? [t, m] : [m, t]);
  const done = (m: State, t: State, wait: Step["wait"], other: boolean, why: string): Step => ({ states: after(m, t), wait, other, why });

  if (op === "load") {
    if (mine !== "I") return done(mine, theirs, ".", false, `${me} may read the line, so nothing leaves the core.`);
    if (theirs === "M" || theirs === "E") return done("S", "S", "c", true, `${me} waits until ${you}, which may write the line, hands over the data and keeps only the right to read.`);
    if (theirs === "S") return done("S", "S", "m", false, `${me} waits for the data. Nobody has to give anything up: now both may read.`);
    return withE
      ? done("E", "I", "m", false, `${me} waits for the data. No other core has the line, so the right to write comes with it.`)
      : done("S", "I", "m", false, `${me} waits for the data, and gets the right to read.`);
  }
  if (mine === "M") return done("M", "I", ".", false, `${me} may write the line, so nothing leaves the core.`);
  if (mine === "E") return done("M", "I", ".", false, `${me} may write: it was told that nobody else has the line. Nothing leaves the core.`);
  if (mine === "S") {
    return theirs === "S"
      ? done("M", "I", "p", true, `${me} has the data and waits all the same, until ${you} drops its copy.`)
      : done("M", "I", "p", false, `${me} has the data and is alone with it, but wasn't told so. It waits for the right to write.`);
  }
  if (theirs === "S") return done("M", "I", "m", true, `${me} waits for the data, and for ${you} to drop its copy.`);
  if (theirs === "I") return done("M", "I", "m", false, `${me} waits for the data, and gets the right to write with it.`);
  return done("M", "I", "c", true, `${me} waits until ${you} hands over the data and gives up its copy.`);
}

/** The steps of a trace; a beat with no access has none, and changes nothing. */
export function run(trace: Trace, withE: boolean): (Step | null)[] {
  let states: [State, State] = ["I", "I"];
  return trace.map((access) => {
    if (!access) return null;
    const s = step(states, access, withE);
    states = s.states;
    return s;
  });
}

/** "0l 0s - 1l" and, for the protocol without E, a "!" at the end. */
export function parse(text: string): { trace: Trace; withE: boolean } {
  const trace: Trace = [...text.matchAll(/([01])([ls])|-/g)].slice(0, BEATS).map((m) => (m[1] ? { core: Number(m[1]) as 0 | 1, op: m[2] === "l" ? "load" : "store" } : null));
  while (trace.length < BEATS) trace.push(null);
  return { trace, withE: !text.endsWith("!") };
}

/** What a press on a core's cell does: nothing, load, store, nothing. It takes the beat from the other core. */
export function press(trace: Trace, beat: number, core: 0 | 1): Trace {
  const now = trace[beat];
  const op: Op | null = now?.core !== core ? "load" : now.op === "load" ? "store" : null;
  return trace.map((a, i) => (i === beat ? op && { core, op } : a));
}

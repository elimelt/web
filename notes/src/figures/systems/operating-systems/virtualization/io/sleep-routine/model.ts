// A device that has run out of work runs a short routine and goes to sleep.
// The routine is a list of lines the reader puts together. A driver posts one
// request at the same time. every() runs the two against each other in every
// order in which their lines can take effect.

export type Line = "look" | "ask" | "mb" | "sleep";
/** What a routine and the driver beside it are made of. `late`: a store may wait in its processor's buffer. */
export interface Setup {
  lines: Line[];
  driverMb: boolean;
  late: boolean;
}

export type Who = "device" | "driver";
export type Act = "look" | "ask" | "sleep" | "post" | "check";
export interface Event {
  who: Who;
  act: Act;
  /** The line of the routine, for the device. */
  line?: number;
  /** What a look or a check found, or whether a sleeper was woken. */
  found?: boolean;
  /** For a store: how many events later the other side could see it. */
  wait?: number;
}
/** How the request got served: the line that caught it, or null if the device sleeps beside it. */
export interface Order {
  events: Event[];
  caught: number | null;
}
export interface Result {
  orders: Order[];
  stranded: number;
  sleeps: boolean;
  looks: boolean;
}

export const MAX = 6;

interface State {
  /** Lines of each side that have run. */
  d: number;
  g: number;
  posted: boolean;
  asked: boolean;
  /** Stores that have run and that the other side can't see yet, as positions in the run. */
  held: { device: number[]; driver: number[] };
  kicked: boolean;
  asleep: boolean;
  caught: number | null;
}

const DRIVER: Act[] = ["post", "check"];

/**
 * Two orders count as one if every load and every store takes effect in the same place in both: a store that is held back
 * has no effect until it lands. Stores leave a buffer at any time, but before their own side's next barrier or sleep, and
 * loads never pass each other (x86).
 */
export function every({ lines: routine, driverMb, late }: Setup): Result {
  const lines = routine.includes("sleep") ? routine.slice(0, routine.indexOf("sleep") + 1) : routine;
  const sleeps = lines.at(-1) === "sleep";
  const orders = new Map<string, Order>();

  const step = (s: State, run: Event[], key: string): void => {
    const done = () => {
      // A device that never sleeps comes round to its first look again.
      const first = lines.indexOf("look");
      const caught = s.caught ?? (!sleeps && first >= 0 ? first : null);
      if (!orders.has(key)) orders.set(key, { events: run, caught });
    };
    if (s.caught !== null) return done();
    const go = (change: Partial<State>, event: Event | null, mark: string, landed: number[] = []) => {
      const next = event ? [...run, event] : run.map((e, i) => (landed.includes(i) ? { ...e, wait: run.length - 1 - i } : e));
      step({ ...s, held: { ...s.held }, ...change }, next, key + mark);
    };
    let moved = false;
    const line = lines[s.d];
    const isLate = (mb: boolean) => late && !mb;

    // The device's next line.
    if (line && !s.asleep && !((line === "mb" || line === "sleep") && s.held.device.length)) {
      moved = true;
      const d = s.d + 1;
      if (line === "mb") go({ d }, null, "");
      else if (line === "look") go({ d, caught: s.posted ? s.d : null }, { who: "device", act: "look", line: s.d, found: s.posted }, `L${s.d}`);
      else if (line === "sleep") go({ d, asleep: true, caught: s.kicked ? s.d : null }, { who: "device", act: "sleep", line: s.d, found: s.kicked }, "S");
      else {
        const e: Event = { who: "device", act: "ask", line: s.d };
        if (isLate(lines[d] === "mb")) go({ d, held: { ...s.held, device: [...s.held.device, run.length] } }, e, "");
        else go({ d, asked: true }, e, `A${s.d}`);
      }
    }
    // The driver's.
    const act = DRIVER[s.g];
    if (act === "post") {
      moved = true;
      const e: Event = { who: "driver", act };
      if (isLate(driverMb)) go({ g: 1, held: { ...s.held, driver: [run.length] } }, e, "");
      else go({ g: 1, posted: true }, e, "P");
    } else if (act === "check") {
      moved = true;
      const caught = s.asleep && s.asked ? s.d - 1 : null;
      go({ g: 2, kicked: s.asked, caught }, { who: "driver", act, found: s.asked }, "C");
    }
    // A held store lands.
    if (s.held.device.length) {
      moved = true;
      go({ asked: true, held: { ...s.held, device: [] } }, null, "A", s.held.device);
    }
    if (s.held.driver.length) {
      moved = true;
      go({ posted: true, held: { ...s.held, driver: [] } }, null, "P", s.held.driver);
    }
    if (!moved) done();
  };
  step({ d: 0, g: 0, posted: false, asked: false, held: { device: [], driver: [] }, kicked: false, asleep: false, caught: null }, [], "");
  const all = [...orders.values()];
  return { orders: all, stranded: all.filter((o) => o.caught === null).length, sleeps, looks: lines.includes("look") };
}

export const right = (setup: Setup): boolean => {
  const r = every(setup);
  return r.sleeps && r.stranded === 0;
};

/** A line that could go without making a right routine wrong, or -1. */
export const spare = (setup: Setup): number => setup.lines.findIndex((l, i) => l !== "sleep" && right({ ...setup, lines: setup.lines.toSpliced(i, 1) }));

export type Fault = "no sleep, no look" | "never asks" | "no look after asking" | "device store late" | "driver store late" | "both late";

/** Why a routine strands a request, from its lines alone. */
export function fault({ lines, driverMb, late }: Setup): Fault {
  const end = lines.indexOf("sleep");
  if (end < 0) return "no sleep, no look";
  const ask = lines.slice(0, end).indexOf("ask");
  if (ask < 0) return "never asks";
  const look = lines.slice(0, end).lastIndexOf("look");
  if (look < ask) return "no look after asking";
  const between = lines.slice(ask, look).includes("mb");
  if (late && !between && !driverMb) return "both late";
  return late && !between ? "device store late" : "driver store late";
}

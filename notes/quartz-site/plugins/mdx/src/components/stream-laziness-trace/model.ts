// A model of sequential java.util.stream evaluation in OpenJDK 21, free of
// the DOM. Operations become a chain of sinks; the source pushes elements
// into the head one at a time. A pipeline holding a short-circuiting
// operation (limit, findFirst) is driven by copyIntoWithCancel, which asks
// the chain cancellationRequested() before every element. sorted() buffers
// everything until end() and then pushes downstream, checking cancellation
// only if something downstream asked for it; it is a no-op when its input is
// already known to be sorted. count() returns the size without traversing
// anything when the stream is still known to be SIZED (Java 9 and later;
// limit keeps it SIZED). The test checks the event order line by line
// against OpenJDK 21 runs recorded in fixtures.json beside the note.

export type Op = "filter" | "map" | "sorted" | "distinct" | "limit";
export type Terminal = "none" | "findFirst" | "count" | "toList";

export const OPS: Op[] = ["filter", "map", "sorted", "distinct", "limit"];
export const TERMINALS: Terminal[] = ["none", "findFirst", "count", "toList"];
export const SOURCE = ["dee", "bo", "ana", "cy", "bo", "al"];
export const LIMIT = 2;

export const OP_CODE: Record<Op, string> = {
  filter: ".filter(s -> s.length() == 2)",
  map: ".map(String::toUpperCase)",
  sorted: ".sorted()",
  distinct: ".distinct()",
  limit: `.limit(${LIMIT})`,
};
export const TERMINAL_CODE: Record<Terminal, string> = {
  none: "",
  findFirst: ".findFirst()",
  count: ".count()",
  toList: ".toList()",
};

/** What happened to an element at a stage. */
export type Fate = "pass" | "drop" | "buffer" | "taken";

export interface Event {
  /** 0..ops.length-1 for operations, ops.length for the terminal operation. */
  stage: number;
  value: string;
  /** Index of the source element this value came from. */
  origin: number;
  fate: Fate;
}

export interface Trace {
  events: Event[];
  /** The result as Java prints it ("" when there is no terminal operation). */
  result: string;
  /** count() answered from the known size, with no traversal. */
  sizedCount: boolean;
  /** Stages that buffered (a sorted() that was not a no-op). */
  barriers: number[];
}

interface Item {
  value: string;
  origin: number;
}

interface Sink {
  begin(): void;
  accept(x: Item): void;
  end(): void;
  cancellationRequested(): boolean;
}

/** Runs the pipeline over the source and records every arrival at every stage. */
export function trace(ops: Op[], terminal: Terminal, source: string[] = SOURCE): Trace {
  const events: Event[] = [];
  const barriers: number[] = [];
  if (terminal === "none") return { events, result: "", sizedCount: false, barriers };

  // Stream flags known at the input of each stage.
  let sized = true;
  let sorted = false;
  let size = source.length;
  const sortedNoop: boolean[] = [];
  for (const op of ops) {
    sortedNoop.push(op === "sorted" && sorted);
    if (op === "filter" || op === "distinct") sized = false;
    if (op === "map") sorted = false;
    if (op === "sorted") sorted = true;
    if (op === "limit") size = Math.min(size, LIMIT);
  }
  if (terminal === "count" && sized) return { events, result: String(size), sizedCount: true, barriers };

  const shortCircuit = terminal === "findFirst" || ops.includes("limit");
  const log = (stage: number, x: Item, fate: Fate) => {
    const e = { stage, value: x.value, origin: x.origin, fate };
    events.push(e);
    return e;
  };

  // The terminal sink.
  let found: Item | null = null;
  let counted = 0;
  const collected: string[] = [];
  const n = ops.length;
  let sink: Sink = {
    begin() {},
    end() {},
    accept(x) {
      log(n, x, "taken");
      if (terminal === "findFirst") {
        if (!found) found = x;
      } else if (terminal === "count") counted++;
      else collected.push(x.value);
    },
    cancellationRequested: () => terminal === "findFirst" && found !== null,
  };

  // Wrap from the last operation back to the first.
  for (let i = n - 1; i >= 0; i--) {
    const down = sink;
    const op = ops[i];
    const stage = i;
    if (op === "filter") {
      sink = {
        begin: () => down.begin(),
        end: () => down.end(),
        cancellationRequested: () => down.cancellationRequested(),
        accept(x) {
          const keep = x.value.length === 2;
          log(stage, x, keep ? "pass" : "drop");
          if (keep) down.accept(x);
        },
      };
    } else if (op === "map") {
      sink = {
        begin: () => down.begin(),
        end: () => down.end(),
        cancellationRequested: () => down.cancellationRequested(),
        accept(x) {
          log(stage, x, "pass");
          down.accept({ value: x.value.toUpperCase(), origin: x.origin });
        },
      };
    } else if (op === "distinct") {
      let seen = new Set<string>();
      sink = {
        begin() {
          seen = new Set();
          down.begin();
        },
        end: () => down.end(),
        cancellationRequested: () => down.cancellationRequested(),
        accept(x) {
          const fresh = !seen.has(x.value);
          log(stage, x, fresh ? "pass" : "drop");
          if (fresh) {
            seen.add(x.value);
            down.accept(x);
          }
        },
      };
    } else if (op === "limit") {
      let m = LIMIT;
      sink = {
        begin() {
          m = LIMIT;
          down.begin();
        },
        end: () => down.end(),
        cancellationRequested: () => m === 0 || down.cancellationRequested(),
        accept(x) {
          log(stage, x, m > 0 ? "pass" : "drop");
          if (m > 0) {
            m--;
            down.accept(x);
          }
        },
      };
    } else if (sortedNoop[i]) {
      sink = {
        begin: () => down.begin(),
        end: () => down.end(),
        cancellationRequested: () => down.cancellationRequested(),
        accept(x) {
          log(stage, x, "pass");
          down.accept(x);
        },
      };
    } else {
      barriers.push(stage);
      let buf: Item[] = [];
      let asked = false;
      sink = {
        begin() {
          buf = [];
        },
        cancellationRequested() {
          asked = true;
          return false;
        },
        accept(x) {
          log(stage, x, "buffer");
          buf.push(x);
        },
        end() {
          // String's natural order is by UTF-16 code units; a stable sort, like Java's.
          buf.sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
          down.begin();
          for (const x of buf) {
            if (asked && down.cancellationRequested()) break;
            down.accept(x);
          }
          down.end();
          buf = [];
        },
      };
    }
  }

  sink.begin();
  for (let i = 0; i < source.length; i++) {
    if (shortCircuit && sink.cancellationRequested()) break;
    sink.accept({ value: source[i], origin: i });
  }
  sink.end();

  let result: string;
  if (terminal === "findFirst") result = found ? `Optional[${(found as Item).value}]` : "Optional.empty";
  else if (terminal === "count") result = String(counted);
  else result = `[${collected.join(", ")}]`;
  return { events, result, sizedCount: false, barriers: barriers.sort((a, b) => a - b) };
}

/** Lambda calls per stage: filter and map run a lambda on every element that arrives. */
export function lambdaCalls(ops: Op[], t: Trace): { stage: number; op: Op; calls: number }[] {
  return ops
    .map((op, stage) => ({ stage, op, calls: t.events.filter((e) => e.stage === stage).length }))
    .filter((x) => x.op === "filter" || x.op === "map");
}

// ---- Editing the pipeline.

export const MAX_OPS = 6;

export function moveOp(ops: Op[], i: number, d: -1 | 1): Op[] {
  const j = i + d;
  if (j < 0 || j >= ops.length) return ops;
  const out = [...ops];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
export const removeOp = (ops: Op[], i: number): Op[] => ops.filter((_, j) => j !== i);
export const addOp = (ops: Op[], op: Op): Op[] => (ops.length >= MAX_OPS ? ops : [...ops, op]);

export const START_OPS: Op[] = ["filter", "sorted", "map"];
export const START_TERMINAL: Terminal = "findFirst";

// A sequential java.util.stream run over a list, as OpenJDK 21 does it: the
// source hands over one element at a time, each goes down the chain until a
// stage drops or holds it, and a findFirst at the end is asked before every
// element whether it wants more. sorted() holds everything until the source is
// empty. count() needs no run at all while the size is still known.
// Tested against chains recorded from Java (stages.json, fixtures.json).

export type Op = "filter" | "map" | "sorted";
export type End = "findFirst" | "toList" | "count";
export const NAMES = ["dee", "bo", "amy", "cy"];
export const ENDS: End[] = ["findFirst", "toList", "count"];

/** An element reaching a stage; the stage after the last operation is the end. */
export interface Arrival {
  stage: number;
  value: string;
  /** Which source element this was. */
  from: number;
  fate: "pass" | "drop" | "hold" | "taken";
}
export interface Run {
  arrivals: Arrival[];
  result: string;
  /** Source elements read. */
  read: number;
}

interface Item { value: string; from: number }
interface Stage { take(x: Item): void; finish(): void; full(): boolean }

export function run(ops: Op[], end: End, names: string[] = NAMES): Run {
  if (end === "count" && !ops.includes("filter")) return { arrivals: [], result: String(names.length), read: 0 };
  const arrivals: Arrival[] = [];
  const got: string[] = [];
  let next: Stage = {
    take(x) {
      arrivals.push({ stage: ops.length, ...x, fate: "taken" });
      got.push(x.value);
    },
    finish() {},
    full: () => end === "findFirst" && got.length > 0,
  };
  for (let stage = ops.length - 1; stage >= 0; stage--) {
    const op = ops[stage];
    const down = next;
    // A sorted() whose input is sorted already has nothing to wait for.
    const before = ops.slice(0, stage);
    const inOrder = op === "sorted" && before.lastIndexOf("sorted") > before.lastIndexOf("map");
    const held: Item[] = [];
    next = op === "sorted" && !inOrder
      ? {
          take(x) {
            arrivals.push({ stage, ...x, fate: "hold" });
            held.push(x);
          },
          finish() {
            held.sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
            for (const x of held) {
              if (down.full()) break;
              down.take(x);
            }
            down.finish();
          },
          full: () => false,
        }
      : {
          take(x) {
            const keep = op !== "filter" || x.value.length === 2;
            arrivals.push({ stage, ...x, fate: keep ? "pass" : "drop" });
            if (keep) down.take(op === "map" ? { ...x, value: x.value.toUpperCase() } : x);
          },
          finish: () => down.finish(),
          full: () => down.full(),
        };
  }
  let read = 0;
  while (read < names.length && !next.full()) next.take({ value: names[read], from: read++ });
  next.finish();
  const result = end === "count" ? String(got.length) : end === "toList" ? `[${got.join(", ")}]` : got.length ? `Optional[${got[0]}]` : "Optional.empty";
  return { arrivals, result, read };
}

/** How often the lambda of `op` ran. */
export const calls = (ops: Op[], r: Run, op: Op): number => r.arrivals.filter((a) => ops[a.stage] === op).length;

/** One operation of the program as the reader has set it. */
export interface Line { op: Op; on: boolean }
export const START: Line[] = [{ op: "filter", on: true }, { op: "map", on: true }, { op: "sorted", on: false }];

export const active = (lines: Line[]): Op[] => lines.filter((l) => l.on).map((l) => l.op);

export function move(lines: Line[], op: Op, to: number): Line[] {
  const line = lines.find((l) => l.op === op)!;
  const rest = lines.filter((l) => l !== line);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, line);
  return rest;
}

/** "sorted -map filter: findFirst" sets the lines in that order, those with a minus off; any not named go off below. */
export function read(state: string): { lines: Line[]; end: End } {
  const [ops, end] = state.split(":").map((s) => s.trim());
  const named = ops.split(" ").filter(Boolean).map((w) => ({ op: w.replace("-", "") as Op, on: !w.startsWith("-") }));
  const rest = START.filter((l) => !named.some((n) => n.op === l.op)).map((l) => ({ ...l, on: false }));
  return { lines: [...named, ...rest], end: end as End };
}

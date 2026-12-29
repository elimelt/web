// A depth-first search over six small modules, as Python does it for
// `import app`. A clock ticks when a module opens and when it closes, and
// every import that opens nothing is kept with the moment it was met.

export type Graph = Record<string, string[]>;

export const FILES: Graph = {
  app: ["db", "web"],
  db: ["log"],
  log: ["config"],
  config: [],
  web: ["log", "auth"],
  auth: ["db"],
};
export const NAMES = Object.keys(FILES);
export const START = "app";

export interface Span {
  /** First and last tick, both from 1. */
  open: number;
  close: number;
  /** How many modules are open around it. */
  depth: number;
}

export interface Look {
  from: string;
  to: string;
  /** Ticks passed when the import was met. */
  after: number;
  /** The modules from `to` down to `from`, if `to` was still open. */
  loop: string[] | null;
}

export interface Trace {
  spans: Record<string, Span>;
  looks: Look[];
  /** Names in closing order. */
  order: string[];
}

export function trace(graph: Graph, start = START): Trace {
  const spans: Trace["spans"] = {};
  const looks: Look[] = [];
  const order: string[] = [];
  const path: string[] = [];
  let clock = 0;
  const visit = (u: string) => {
    spans[u] = { open: ++clock, close: 0, depth: path.length };
    path.push(u);
    for (const v of graph[u]) {
      if (!spans[v]) visit(v);
      else looks.push({ from: u, to: v, after: clock, loop: spans[v].close ? null : path.slice(path.indexOf(v)) });
    }
    path.pop();
    spans[u].close = ++clock;
    order.push(u);
  };
  visit(start);
  return { spans, looks, order };
}

/** One import more, at the end of a file. `null` for anything that isn't a new import between two of the modules. */
export function added(state: string): Graph | null {
  const [from, to, more] = state.split(">");
  if (more !== undefined || !FILES[from] || !FILES[to] || from === to || FILES[from].includes(to)) return null;
  return { ...FILES, [from]: [...FILES[from], to] };
}

/** Every import the reader can add. */
export const ADDABLE: string[] = NAMES.flatMap((u) => NAMES.filter((v) => added(`${u}>${v}`)).map((v) => `${u}>${v}`));

const BEFORE = trace(FILES);
/** Modules that no longer open and close when they did, or no longer inside the same ones. */
export const moved = (t: Trace): string[] => NAMES.filter((m) => (["open", "close", "depth"] as const).some((k) => t.spans[m][k] !== BEFORE.spans[m][k]));

// N = 3, R = W = 2 over a preference list of six nodes. The write goes to the
// first three that are up, then the read asks the first three that are up, and
// any two of them may answer first. No hint has been handed back in between.

export const NODES = ["A", "B", "C", "D", "E", "F"] as const;
export const N = 3;

export interface Up {
  write: boolean[];
  read: boolean[];
}

export interface Outcome {
  /** Nodes the write reached. */
  has: number[];
  /** For a substitute, the home node its copy is meant for. */
  hintFor: (number | null)[];
  asked: number[];
  /** The pairs that may answer first, and whether either has the write. */
  pairs: { pair: [number, number]; finds: boolean }[];
}

const firstUp = (up: boolean[]): number[] => NODES.map((_, i) => i).filter((i) => up[i]).slice(0, N);

export function run({ write, read }: Up): Outcome {
  const has = firstUp(write);
  const homesDown = [0, 1, 2].filter((i) => !write[i]);
  const hintFor: (number | null)[] = NODES.map(() => null);
  has.filter((i) => i >= N).forEach((i, k) => (hintFor[i] = homesDown[k]));
  const asked = firstUp(read);
  const pairs: Outcome["pairs"] = [];
  for (let i = 0; i < asked.length; i++)
    for (let j = i + 1; j < asked.length; j++)
      pairs.push({ pair: [asked[i], asked[j]], finds: has.includes(asked[i]) || has.includes(asked[j]) });
  return { has, hintFor, asked, pairs };
}

export const allUp = (): boolean[] => NODES.map(() => true);

/** "write AB / read C": the nodes that are down at each moment. */
export function parse(state: string): Up {
  const [w = "", r = ""] = state.split("/");
  const up = (s: string) => NODES.map((n) => !s.replace(/write|read/, "").includes(n));
  return { write: up(w), read: up(r) };
}

/** What the page opens with: A and B were down for the write and are back for the read, which can miss it. */
export const OPENING: Up = parse("write AB / read");

// Who holds which end of a pipe, and how the pipeline ends because of it.
// A process that sleeps in read or write is woken only by what others do, so
// the end is found by letting every process that can finish do so, until
// none can.

export const ROWS = ["shell", "left", "right"] as const;
export const ENDS = ["write", "read"] as const;
export type Row = (typeof ROWS)[number];
export type End = (typeof ENDS)[number];
/** A spare descriptor: whose, and for which end. */
export type Spare = `${Row}-${End}`;

export const SPARES: Spare[] = ROWS.flatMap((r) => ENDS.map((e): Spare => `${r}-${e}`));

/** `ls dir | wc -l` ends when the reader sees end of file, `yes | head -n1` when the writer is killed. */
export type Pipeline = "ls" | "yes";
export const NAMES: Record<Pipeline, Record<Row, string>> = {
  ls: { shell: "the shell", left: "ls", right: "wc" },
  yes: { shell: "the shell", left: "yes", right: "head" },
};

export interface Outcome {
  hung: boolean;
  /** What the terminal shows before the next prompt. */
  out: string;
  gone: Row[];
  /** Processes, the asleep one included, whose open copy keeps the pipeline from ending. */
  holders: Row[];
}

export function run(pipeline: Pipeline, open: ReadonlySet<Spare>): Outcome {
  const alive = new Set<Row>(ROWS);
  const holds = (r: Row, e: End) => alive.has(r) && (open.has(`${r}-${e}`) || (r === "left" && e === "write") || (r === "right" && e === "read"));
  const held = (e: End) => ROWS.filter((r) => holds(r, e));
  const canEnd: Record<Row, () => boolean> = {
    // ls has a few names to write, and the pipe has room for them. yes never stops, so only a signal ends it.
    left: () => pipeline === "ls" || held("read").length === 0,
    // wc reads to the end of file. head has its line at once.
    right: () => (pipeline === "ls" ? held("write").length === 0 : true),
    shell: () => !alive.has("left") && !alive.has("right"),
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (const r of ROWS) if (alive.has(r) && canEnd[r]()) changed = alive.delete(r);
  }
  const hung = alive.size > 0;
  return {
    hung,
    out: pipeline === "yes" ? "y" : hung ? "" : "3",
    gone: ROWS.filter((r) => !alive.has(r)),
    holders: hung ? held(pipeline === "ls" ? "write" : "read") : [],
  };
}

/** The fewest closes after which neither pipeline hangs. */
export function fewest(): number {
  let best = SPARES.length;
  for (let m = 0; m < 1 << SPARES.length; m++) {
    const open = new Set(SPARES.filter((_, i) => (m >> i) & 1));
    if (!run("ls", open).hung && !run("yes", open).hung) best = Math.min(best, SPARES.length - open.size);
  }
  return best;
}

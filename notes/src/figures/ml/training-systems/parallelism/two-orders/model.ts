// The order of work in a pipeline under GPipe and under 1F1B. A stage starts
// its next piece of work when it is free and the input has arrived. A forward
// pass takes 1 unit, a backward pass 2, and messages take no time.

export type Order = "gpipe" | "1f1b";

export interface Work {
  stage: number;
  phase: "F" | "B";
  microbatch: number;
  start: number;
  length: number;
}

const LENGTH = { F: 1, B: 2 };

function sequence(order: Order, p: number, m: number, stage: number): Pick<Work, "phase" | "microbatch">[] {
  // Forward passes ahead of the first backward one.
  const ahead = order === "gpipe" ? m : Math.min(p - stage, m);
  const out: Pick<Work, "phase" | "microbatch">[] = [];
  for (let k = 0; k < ahead; k++) out.push({ phase: "F", microbatch: k });
  for (let k = 0; k < m; k++) {
    out.push({ phase: "B", microbatch: k });
    if (ahead + k < m) out.push({ phase: "F", microbatch: ahead + k });
  }
  return out;
}

export function run(order: Order, p: number, m: number): { work: Work[]; end: number; held: number[] } {
  const queues = Array.from({ length: p }, (_, i) => sequence(order, p, m, i));
  const free = new Array<number>(p).fill(0);
  const done = new Map<string, number>();
  const work: Work[] = [];
  for (let moved = true; moved; ) {
    moved = false;
    for (let i = 0; i < p; i++) {
      for (let next = queues[i][0]; next; next = queues[i][0]) {
        const { phase, microbatch: k } = next;
        const needs = phase === "F" ? (i ? `F${k}/${i - 1}` : "") : i === p - 1 ? `F${k}/${i}` : `B${k}/${i + 1}`;
        if (needs && !done.has(needs)) break;
        const start = Math.max(free[i], needs ? done.get(needs)! : 0);
        free[i] = start + LENGTH[phase];
        done.set(`${phase}${k}/${i}`, free[i]);
        work.push({ stage: i, phase, microbatch: k, start, length: LENGTH[phase] });
        queues[i].shift();
        moved = true;
      }
    }
  }
  // A microbatch's activations are held from its forward to the end of its backward pass.
  const held = queues.map((_, i) => {
    const mine = work.filter((w) => w.stage === i);
    let now = 0;
    let most = 0;
    for (const w of mine) {
      if (w.phase === "F") most = Math.max(most, ++now);
      else now--;
    }
    return most;
  });
  return { work, end: Math.max(...free), held };
}

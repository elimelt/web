// What each step of a small program does to the page table entries of a parent
// and its child, and which accesses fault. Follows mm/memory.c for private
// anonymous memory; model.test.ts compares it with counts from the kernel.

export type Op = "read" | "write" | "drop" | "fork" | "exit";
export interface Step { op: Op; child?: boolean; range?: "all" | "first" | "last" }

/** What the kernel had put off, and does in the fault. */
export type Kind = "zero page" | "new frame" | "copy" | "unlock";
/** An entry: nothing, or a frame (0 is the shared zero page) that may or may not be written. */
export interface Entry { frame: number; writable: boolean }
export interface Cell { entry: Entry | null; fault: Kind | null }
export interface Row { step: Step; parent: Cell[]; child: Cell[] | null; faults: number; frames: number }

export function run(steps: Step[], pages: number): Row[] {
  let parent: (Entry | null)[] = Array(pages).fill(null);
  let child: (Entry | null)[] | null = null;
  let next = 1;
  // fork copies no entries of a region that has never been written.
  let written = false;

  return steps.map((step) => {
    const faults = new Map<number, Kind>();
    if (step.op === "fork") {
      child = parent.map((e) => (written && e ? { ...e, writable: false } : null));
      parent = parent.map((e) => (e ? { ...e, writable: false } : null));
    } else if (step.op === "exit") {
      child = null;
    } else {
      const mine = step.child ? child! : parent;
      const other = step.child ? parent : child;
      const from = step.range === "last" ? pages / 2 : 0;
      const to = step.range === "first" ? pages / 2 : pages;
      for (let i = from; i < to; i++) {
        const e = mine[i];
        if (step.op === "drop") mine[i] = null;
        else if (step.op === "read") {
          if (e) continue;
          mine[i] = { frame: 0, writable: false };
          faults.set(i, "zero page");
        } else {
          written = true;
          if (e?.writable) continue;
          const shared = !!e?.frame && other?.[i]?.frame === e.frame;
          const kind = !e?.frame ? "new frame" : shared ? "copy" : "unlock";
          mine[i] = { frame: kind === "unlock" ? e!.frame : next++, writable: true };
          faults.set(i, kind);
        }
      }
    }
    const cells = (table: (Entry | null)[], acting: boolean): Cell[] => table.map((entry, i) => ({ entry: entry && { ...entry }, fault: (acting && faults.get(i)) || null }));
    const live = new Set([...parent, ...(child ?? [])].flatMap((e) => (e?.frame ? [e.frame] : [])));
    return { step, parent: cells(parent, !step.child), child: child && cells(child, !!step.child), faults: faults.size, frames: live.size };
  });
}

/** Leaves out steps that make no sense where they stand: a child's without a child, a second fork. */
export function sensible(steps: Step[]): Step[] {
  let child = false;
  return steps.filter((s) => {
    if (s.op === "fork") return child ? false : (child = true);
    if (s.op === "exit") return child ? !(child = false) : false;
    return !s.child || child;
  });
}

const LETTER: Record<string, Op> = { r: "read", w: "write", d: "drop", f: "fork", F: "exit" };
const RANGE = { a: "all", h: "first", t: "last" } as const;

/** Reads "wafxFxwa", the notation of step_faults.c: a letter for the step and one for its range. */
export function parse(text: string): Step[] {
  return (text.match(/../g) ?? []).map(([op, range]) => {
    if (op === "f" || op === "F") return { op: LETTER[op] };
    const child = op !== op.toLowerCase();
    return { op: LETTER[op.toLowerCase()], range: RANGE[range as "a"], ...(child && { child }) };
  });
}

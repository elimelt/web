// Free memory as the kernel's buddy allocator keeps it: which frames are free
// decides everything, because a free block merges with one partner only, the
// one whose first frame number differs in the bit of the block's size.
// The rule is __free_one_page() and page_is_buddy() in Linux 7.4.

export interface Block { at: number; order: number }
export type Stop = "used" | "pieces" | "outside";
export interface Step { order: number; at: number; partner: number; result: "merged" | Stop }

/** 32 frames from the refused machine: the first is number 0x1a3c0, and only the frames in USED are in use. */
export const FIRST = 0x1a3c0;
export const FRAMES = 32;
export const TOP = 5;
export const USED = [3, 19];

export const partner = (at: number, order: number): number => at ^ (1 << order);

/** The free blocks that a set of free frames makes, lowest address first. */
export function blocks(free: boolean[], top = TOP): Block[] {
  const out: Block[] = [];
  let level = new Set(free.flatMap((f, i) => (f ? [i] : [])));
  for (let order = 0; order <= top; order++) {
    const next = new Set<number>();
    for (const at of level) {
      if (order < top && level.has(partner(at, order))) next.add(Math.min(at, partner(at, order)));
      else out.push({ at, order });
    }
    level = next;
  }
  return out.sort((a, b) => a.at - b.at);
}

/** What the kernel does when frame `at` comes back: try the partner, merge, move up one size, until a partner isn't free whole. */
export function giveBack(free: boolean[], frame: number): Step[] {
  const before = new Map(blocks(free).map((b) => [b.at, b.order]));
  const steps: Step[] = [];
  let at = frame;
  for (let order = 0; order <= TOP; order++) {
    const other = partner(at, order);
    if (other >= free.length) return [...steps, { order, at, partner: other, result: "outside" }];
    if (before.get(other) !== order) {
      const some = free.slice(other, other + (1 << order)).some(Boolean);
      return [...steps, { order, at, partner: other, result: some ? "pieces" : "used" }];
    }
    steps.push({ order, at, partner: other, result: "merged" });
    at = Math.min(at, other);
  }
  return steps;
}

export const largest = (free: boolean[]): number => Math.max(-1, ...blocks(free).map((b) => b.order));

/** The longest run of free frames in a row, wherever it starts. */
export function longestRun(free: boolean[]): number {
  let best = 0;
  let run = 0;
  for (const f of free) best = Math.max(best, (run = f ? run + 1 : 0));
  return best;
}

export const start = (): boolean[] => Array.from({ length: FRAMES }, (_, i) => !USED.includes(i));

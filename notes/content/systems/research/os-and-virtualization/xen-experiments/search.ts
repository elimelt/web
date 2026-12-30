// Tries every sequence of moves a guest has, with each check switched off in
// turn, until a page table points at the neighbour's frame.
//   node search.ts [--no-read-only]
import { CHECKS, VALUES, checks, moves, play, start, won } from "../../../../../src/figures/systems/research/os-and-virtualization/xen/frame-uses/game.ts";
import type { Check, Frame } from "../../../../../src/figures/systems/research/os-and-virtualization/xen/frame-uses/game.ts";
import { Refused } from "./frames.ts";

const code = (e: Frame["words"][number]) => (e ? 1 + 2 * e.frame + Number(e.write) : 0);
const key = (all: Frame[]) => {
  let k = 0;
  for (const f of all) k = ((k * 9 + code(f.words[0])) * 9 + code(f.words[1])) * 16 + f.table * 8 + f.writable;
  return k;
};

/** Breadth first, so the first win is a shortest one. */
export function search(off: Check | null, { readOnly = true, each = (_: Frame[]) => {} } = {}) {
  const on = checks(off);
  const seen = new Set([key(start())]);
  let layer = [start()];
  for (let steps = 1; layer.length; steps++) {
    const next: Frame[][] = [];
    for (const all of layer) {
      for (const move of moves(all)) {
        if (!readOnly && move.do === "write" && move.entry && !move.entry.write) continue;
        let to: Frame[];
        try {
          to = play(all, move, on);
        } catch (e) {
          if (e instanceof Refused) continue;
          throw e;
        }
        const k = key(to);
        if (seen.has(k)) continue;
        seen.add(k);
        if (won(to)) return { steps, states: seen.size };
        each(to);
        next.push(to);
      }
    }
    layer = next;
  }
  return { steps: null, states: seen.size };
}

if (process.argv[1] === import.meta.filename) {
  for (const off of [...CHECKS, null]) {
    const { steps, states } = search(off, { readOnly: !process.argv.includes("--no-read-only") });
    console.log(`${off ? `without ${off}` : "all four on"}: ${steps ? `in after ${steps}` : "never in"}, ${states} states seen (${VALUES.length} values a word)`);
  }
}

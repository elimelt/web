// 1,000 training runs per network size, one square each, by where they ended.

export interface Run {
  h: number;
  seed: number;
  steps: number;
  lr: number;
  n: number;
  solved: number;
  stuck_floors: Record<string, number | undefined>;
}

const COLS = 100;
const CELL = 6;
const TALL = 10;

/** Counts for one size: solved, then stuck with 2 inputs merged, 3 merged, and the rest. */
export function parts(r: Run): number[] {
  const two = r.stuck_floors["0.35"] ?? 0;
  const three = r.stuck_floors["0.48"] ?? 0;
  return [r.solved, two, three, r.n - r.solved - two - three];
}

/** Squares from..to filled column by column, as one path. */
export function cells(from: number, to: number): string {
  let d = "";
  for (let i = from; i < to; ) {
    const col = Math.floor(i / TALL);
    const top = i % TALL;
    if (top === 0 && to - i >= TALL) {
      const wide = Math.floor((to - i) / TALL);
      d += `M${col * CELL} 0h${wide * CELL}v${TALL * CELL}h${-wide * CELL}z`;
      i += wide * TALL;
    } else {
      const k = Math.min(TALL - top, to - i);
      d += `M${col * CELL} ${top * CELL}h${CELL}v${k * CELL}h${-CELL}z`;
      i += k;
    }
  }
  return d;
}

const KEYS = ["learned it (the count at the right)", "stuck at 0.35: two inputs with different answers on one point", "stuck at 0.48: three inputs on one point", "at 0.69: no better than guessing"];

export function render(runs: Run[]): string {
  const W = COLS * CELL;
  const H = TALL * CELL;
  const lines =
    Array.from({ length: COLS - 1 }, (_, i) => `M${(i + 1) * CELL} 0V${H}`).join("") + Array.from({ length: TALL - 1 }, (_, i) => `M0 ${(i + 1) * CELL}H${W}`).join("");
  const rows = runs
    .map((r) => {
      let at = 0;
      const ps = parts(r);
      const shapes = ps.map((n, k) => (n ? `<path class="ns-${k}" d="${cells(at, (at += n))}"/>` : "")).join("");
      return `<div class="ns-row"><p><b>${r.h}</b> units</p><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${r.h} units: ${r.solved} of ${r.n} runs learned it">${shapes}<path class="ns-cut" d="${lines}"/></svg><p class="ns-count">${r.solved}</p></div>`;
    })
    .join("\n");
  return `${rows}\n<p class="ns-key">${KEYS.map((k, i) => `<span><i class="ns-c${i}"></i>${k}</span>`).join("")}</p>`;
}

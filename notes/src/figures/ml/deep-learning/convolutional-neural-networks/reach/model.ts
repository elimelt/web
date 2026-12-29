// Which image pixels can reach one unit of a stack of layers, and by how many
// paths. Kernels are square, so the count in two dimensions is the product of
// two counts in one. Moved from the older receptive-field figure and still
// tested against the matrices of ...-receptive-stack/paths.py.

export interface Layer {
  k: number; // kernel size
  s: number; // stride
  d: number; // dilation
}

export const KINDS: Record<string, { name: string; layer: Layer | null }> = {
  c3: { name: "3×3", layer: { k: 3, s: 1, d: 1 } },
  c3d2: { name: "3×3, every 2nd pixel", layer: { k: 3, s: 1, d: 2 } },
  c3d4: { name: "3×3, every 4th pixel", layer: { k: 3, s: 1, d: 4 } },
  c5: { name: "5×5", layer: { k: 5, s: 1, d: 1 } },
  c7: { name: "7×7", layer: { k: 7, s: 1, d: 1 } },
  p2: { name: "pool 2×2", layer: { k: 2, s: 2, d: 1 } },
  none: { name: "–", layer: null },
};
export const SLOTS = 4;
export const OPENING = ["c3d2", "c3d2", "c3d2", "none"];

export const layers = (kinds: string[]): Layer[] => kinds.flatMap((k) => KINDS[k]?.layer ?? []);

/** Reach and spacing after each layer: r += (k - 1) d j, then j *= s. */
export function recurrence(stack: Layer[]): { r: number; j: number }[] {
  let r = 1;
  let j = 1;
  return stack.map((l) => {
    r += (l.k - 1) * l.d * j;
    j *= l.s;
    return { r, j };
  });
}

/** Paths from each input position to output unit `unit` along one axis, walking back down. */
export function paths(stack: Layer[], unit = 0): number[] {
  let counts = new Map([[unit, 1]]);
  for (const { k, s, d } of [...stack].reverse()) {
    const below = new Map<number, number>();
    for (const [i, c] of counts) for (let t = 0; t < k; t++) below.set(s * i + d * t, (below.get(s * i + d * t) ?? 0) + c);
    counts = below;
  }
  return Array.from({ length: Math.max(...counts.keys()) + 1 }, (_, i) => counts.get(i) ?? 0);
}

export interface Reach {
  line: number[]; // paths along one axis
  side: number;
  reached: number; // pixels of side x side with a path
}
export function reach(stack: Layer[]): Reach {
  const line = paths(stack);
  return { line, side: line.length, reached: line.filter(Boolean).length ** 2 };
}

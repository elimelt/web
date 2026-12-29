// A tree with one vertex of degree 4, one of degree 3 and no other branching.

export interface Vertex { x: number; y: number }
export const VERTICES: Vertex[] = [
  { x: 118, y: 84 }, // 0: degree 4
  { x: 176, y: 84 },
  { x: 234, y: 84 }, // 2: degree 3
  { x: 72, y: 48 },
  { x: 22, y: 22 },
  { x: 64, y: 122 },
  { x: 140, y: 136 },
  { x: 280, y: 48 },
  { x: 262, y: 128 },
  { x: 314, y: 134 },
];
export const EDGES: [number, number][] = [[0, 1], [1, 2], [0, 3], [3, 4], [0, 5], [0, 6], [2, 7], [2, 8], [8, 9]];

export const degrees = (n: number, edges: [number, number][]): number[] => {
  const d = new Array<number>(n).fill(0);
  for (const [u, v] of edges) {
    d[u] += 1;
    d[v] += 1;
  }
  return d;
};
export const leaves = (d: number[]): number => 2 + d.filter((x) => x >= 3).reduce((sum, x) => sum + x - 2, 0);

// Multi-source breadth-first search on a grid maze, written as the note's
// template: the graph is never stored, and neighbors(u) lists the open cells
// next to cell u. Cells are numbered row by row, u = row * w + col.

export interface Maze {
  w: number;
  h: number;
  /** wall[u] is true for a blocked cell. */
  wall: boolean[];
  /** Source cells in the order they were placed; that order breaks ties. */
  sources: number[];
}

export interface Search {
  /** Moves from the nearest source, or -1 for a cell no source reaches. */
  dist: Int32Array;
  /** The cell each cell was discovered from, or -1 for sources and unreached cells. */
  parent: Int32Array;
  /** Index into maze.sources of the source whose search reached the cell, or -1. */
  root: Int32Array;
  /** Cells in the order they were enqueued. */
  order: number[];
}

/** Up, right, down, left: the order neighbors are scanned in. */
export function neighbors(m: Maze, u: number): number[] {
  const r = Math.floor(u / m.w);
  const c = u % m.w;
  const out: number[] = [];
  if (r > 0 && !m.wall[u - m.w]) out.push(u - m.w);
  if (c < m.w - 1 && !m.wall[u + 1]) out.push(u + 1);
  if (r < m.h - 1 && !m.wall[u + m.w]) out.push(u + m.w);
  if (c > 0 && !m.wall[u - 1]) out.push(u - 1);
  return out;
}

export function bfs(m: Maze): Search {
  const n = m.w * m.h;
  const dist = new Int32Array(n).fill(-1);
  const parent = new Int32Array(n).fill(-1);
  const root = new Int32Array(n).fill(-1);
  const queue: number[] = [];
  m.sources.forEach((s, k) => {
    if (m.wall[s] || dist[s] >= 0) return;
    dist[s] = 0;
    root[s] = k;
    queue.push(s);
  });
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head];
    for (const v of neighbors(m, u)) {
      if (dist[v] < 0) {
        // Marked when enqueued, as in the template.
        dist[v] = dist[u] + 1;
        parent[v] = u;
        root[v] = root[u];
        queue.push(v);
      }
    }
  }
  return { dist, parent, root, order: queue };
}

/** The parent path from cell t back to its source, t first; empty if t is unreached. */
export function path(s: Search, t: number): number[] {
  if (s.dist[t] < 0) return [];
  const out: number[] = [];
  for (let u = t; u >= 0; u = s.parent[u]) out.push(u);
  return out;
}

export interface Stats {
  open: number;
  reached: number;
  farthest: number;
  /** Cells reached from each source, in source order. */
  share: number[];
}

export function stats(m: Maze, s: Search): Stats {
  let open = 0;
  let reached = 0;
  let farthest = 0;
  const share = m.sources.map(() => 0);
  for (let u = 0; u < m.w * m.h; u++) {
    if (m.wall[u]) continue;
    open++;
    if (s.dist[u] >= 0) {
      reached++;
      farthest = Math.max(farthest, s.dist[u]);
      share[s.root[u]]++;
    }
  }
  return { open, reached, farthest, share };
}

/** At most this many sources; each gets its own series color. */
export const MAX_SOURCES = 4;

/** Reads a maze from rows of text: '#' wall, 'S' source, anything else open. */
export function parse(rows: string[]): Maze {
  const h = rows.length;
  const w = rows[0].length;
  const wall: boolean[] = [];
  const sources: number[] = [];
  rows.forEach((row, r) => {
    for (let c = 0; c < w; c++) {
      const ch = row[c] ?? ".";
      wall.push(ch === "#");
      if (ch === "S") sources.push(r * w + c);
    }
  });
  return { w, h, wall, sources };
}

/** Puts a wall on cell u or takes it away; a wall removes any source there. */
export function setWall(m: Maze, u: number, on: boolean): Maze {
  if (m.wall[u] === on) return m;
  const wall = m.wall.slice();
  wall[u] = on;
  return { ...m, wall, sources: on ? m.sources.filter((s) => s !== u) : m.sources };
}

/** Adds a source at u, or removes the one there. Fails past MAX_SOURCES. */
export function toggleSource(m: Maze, u: number): { maze: Maze; ok: boolean } {
  if (m.sources.includes(u)) return { maze: { ...m, sources: m.sources.filter((s) => s !== u) }, ok: true };
  if (m.sources.length >= MAX_SOURCES) return { maze: m, ok: false };
  const wall = m.wall.slice();
  wall[u] = false;
  return { maze: { ...m, wall, sources: [...m.sources, u] }, ok: true };
}

/** The maze the figure opens on: rooms joined by doors, one source in a corner. */
export const START = [
  "S....#.........#.....",
  ".###.#.#######.#.###.",
  ".#...#.#.....#...#...",
  ".#.###.#.###.#####.##",
  ".#.....#.#.#.......#.",
  ".#######.#.#######.#.",
  ".........#.......#...",
  "########.#######.###.",
  "#......#.......#.#...",
  "#.####.#######.#.#.##",
  "#.#..#.........#...#.",
  "#.#.##########.#####.",
  "....................#",
];

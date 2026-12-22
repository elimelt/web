// Markup for the maze BFS figure. The build draws the opening maze with the
// search already run, so the page shows the finished figure before any
// script; the client redraws the same parts from these functions.

import { esc } from "../../shared/format";
import { bfs, parse, path, stats, START, type Maze, type Search } from "./model";

export type Tool = "wall" | "source";

export const CELL = 28;
/** Distance contours are drawn every this many moves. */
export const BAND = 5;

const cx = (m: Maze, u: number) => (u % m.w) * CELL + CELL / 2;
const cy = (m: Maze, u: number) => Math.floor(u / m.w) * CELL + CELL / 2;

/** The open cell with the largest distance, ties to the lowest index; the opening cursor. */
export function farthest(m: Maze, s: Search): number {
  let best = -1;
  for (let u = 0; u < m.w * m.h; u++) if (s.dist[u] >= 0 && (best < 0 || s.dist[u] > s.dist[best])) best = u;
  return best < 0 ? 0 : best;
}

export function svg(m: Maze, s: Search, cursor: number): string {
  const W = m.w * CELL;
  const H = m.h * CELL;
  const max = Math.max(1, ...s.dist);
  const cells: string[] = [];
  for (let u = 0; u < m.w * m.h; u++) {
    const x = (u % m.w) * CELL;
    const y = Math.floor(u / m.w) * CELL;
    let cls: string;
    let style = "";
    if (m.wall[u]) cls = "maze-bfs-wall";
    else if (s.dist[u] < 0) cls = "maze-bfs-unreached";
    else {
      cls = `maze-bfs-open maze-bfs-r${s.root[u]}`;
      style = ` fill-opacity="${(0.78 - (0.66 * s.dist[u]) / max).toFixed(3)}"`;
    }
    cells.push(`<rect class="${cls}" x="${x}" y="${y}" width="${CELL}" height="${CELL}"${style}/>`);
  }

  // Contours between cells in different bands of BAND moves, and heavier
  // lines where two sources' regions meet.
  const contour: string[] = [];
  const border: string[] = [];
  for (let u = 0; u < m.w * m.h; u++) {
    if (s.dist[u] < 0) continue;
    const x = (u % m.w) * CELL;
    const y = Math.floor(u / m.w) * CELL;
    const right = u % m.w < m.w - 1 ? u + 1 : -1;
    const down = u + m.w < m.w * m.h ? u + m.w : -1;
    for (const [v, seg] of [
      [right, `M${x + CELL} ${y}v${CELL}`],
      [down, `M${x} ${y + CELL}h${CELL}`],
    ] as Array<[number, string]>) {
      if (v < 0 || s.dist[v] < 0) continue;
      if (s.root[v] !== s.root[u]) border.push(seg);
      else if (Math.floor(s.dist[v] / BAND) !== Math.floor(s.dist[u] / BAND)) contour.push(seg);
    }
  }

  const trail = path(s, cursor);
  const line = trail.length > 1 ? `<polyline class="maze-bfs-path" points="${trail.map((u) => `${cx(m, u)},${cy(m, u)}`).join(" ")}"/>` : "";
  const srcs = m.sources
    .map(
      (u, k) =>
        `<g class="maze-bfs-src maze-bfs-r${k}"><circle cx="${cx(m, u)}" cy="${cy(m, u)}" r="11"/><text x="${cx(m, u)}" y="${cy(m, u)}" text-anchor="middle" dominant-baseline="central">${k + 1}</text></g>`,
    )
    .join("");
  const cur = `<rect class="maze-bfs-cursor" x="${(cursor % m.w) * CELL + 1.5}" y="${Math.floor(cursor / m.w) * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" rx="3"/>`;
  return [
    `<svg class="maze-bfs-svg" viewBox="-1 -1 ${W + 2} ${H + 2}" tabindex="0" role="application" aria-roledescription="maze" aria-label="Grid maze, ${m.w} by ${m.h} cells. Arrow keys move the cursor; Enter or Space applies the chosen tool.">`,
    cells.join(""),
    `<path class="maze-bfs-contour" d="${contour.join("")}"/>`,
    `<path class="maze-bfs-border" d="${border.join("")}"/>`,
    `<rect class="maze-bfs-frame" x="0" y="0" width="${W}" height="${H}"/>`,
    line,
    srcs,
    cur,
    `</svg>`,
  ].join("");
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function readout(m: Maze, s: Search, cursor: number): string {
  const where = `Row ${Math.floor(cursor / m.w) + 1}, column ${(cursor % m.w) + 1}`;
  if (m.wall[cursor]) return `${where} is a wall.`;
  if (!m.sources.length) return `${where}. Place a source to start the search.`;
  if (s.dist[cursor] < 0) return `${where}: no source reaches this cell.`;
  if (s.dist[cursor] === 0) return `${where} is source ${s.root[cursor] + 1}, at distance 0.`;
  return `${where}: ${plural(s.dist[cursor], "move")} from source ${s.root[cursor] + 1}. The line is its parent path, one shortest path.`;
}

export function summary(m: Maze, s: Search): string {
  const st = stats(m, s);
  if (!m.sources.length) return `No sources, so every open cell is unreached.`;
  const lead = `The search reaches ${st.reached} of ${st.open} open cells, the farthest ${plural(st.farthest, "move")} from a source.`;
  if (m.sources.length === 1) return lead;
  return `${lead} ${st.share.map((n, k) => `${k ? "source" : "Source"} ${k + 1} is nearest for ${plural(n, "cell")}`).join("; ")}.`;
}

const toolButton = (tool: Tool, label: string, pressed: boolean) =>
  `<button type="button" name="tool" value="${tool}" aria-pressed="${pressed}" disabled>${label}</button>`;

export function render(): string {
  const m = parse(START);
  const s = bfs(m);
  const cursor = farthest(m, s);
  return [
    `<figure class="maze-bfs">`,
    `<div class="maze-bfs-tools" role="group" aria-label="Clicking a cell">`,
    `<span class="maze-bfs-label">Clicking a cell</span>`,
    toolButton("wall", "toggles a wall", true),
    toolButton("source", "toggles a source", false),
    `<span class="maze-bfs-gap"></span>`,
    `<button type="button" name="clear" disabled>Clear walls</button>`,
    `<button type="button" name="reset" disabled>Reset</button>`,
    `</div>`,
    `<div class="maze-bfs-plot" data-part="plot">${svg(m, s, cursor)}</div>`,
    `<p class="maze-bfs-readout" data-part="readout" aria-live="polite">${esc(readout(m, s, cursor))}</p>`,
    `<p class="maze-bfs-summary" data-part="summary">${esc(summary(m, s))}</p>`,
    `<figcaption>Breadth-first search from every source at once, run in the page on the maze as drawn. A cell's shade is its distance to the nearest source, its color the source whose search reached it first, and the thin lines mark every ${BAND} moves. Pointing at a cell draws its parent path. Drag across cells to draw walls; up to four sources.</figcaption>`,
    `</figure>`,
  ].join("");
}

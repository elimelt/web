// Browser side of the maze BFS figure: painting walls and sources reruns the
// search, and pointing at a cell (or moving the keyboard cursor) draws its
// parent path.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { bfs, MAX_SOURCES, parse, setWall, START, toggleSource, type Maze } from "./model";
import { CELL, farthest, readout, summary, svg, type Tool } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.maze-bfs");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const plot = part("plot");
  let maze: Maze = parse(START);
  let search = bfs(maze);
  let cursor = farthest(maze, search);
  let tool: Tool = "wall";
  let note = "";
  /** While dragging with the wall tool: whether the drag adds or removes walls. */
  let painting: boolean | null = null;
  let lastPainted = -1;

  const draw = () => {
    const hadFocus = document.activeElement === plot.querySelector("svg");
    plot.innerHTML = svg(maze, search, cursor);
    if (hadFocus) plot.querySelector<SVGSVGElement>("svg")!.focus();
    part("readout").textContent = note || readout(maze, search, cursor);
    part("summary").textContent = summary(maze, search);
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="tool"]')) b.setAttribute("aria-pressed", String(b.value === tool));
  };
  const frame = frameScheduler(draw);
  const update = (next: Maze) => {
    if (next !== maze) {
      maze = next;
      search = bfs(maze);
    }
    frame.schedule();
  };

  const cellAt = (event: PointerEvent): number | null => {
    const el = plot.querySelector<SVGSVGElement>("svg");
    const p = el && svgPoint(el, event);
    if (!p) return null;
    const c = Math.floor(p.x / CELL);
    const r = Math.floor(p.y / CELL);
    if (c < 0 || r < 0 || c >= maze.w || r >= maze.h) return null;
    return r * maze.w + c;
  };

  const apply = (u: number) => {
    note = "";
    if (tool === "wall") update(setWall(maze, u, !maze.wall[u]));
    else {
      const t = toggleSource(maze, u);
      if (!t.ok) note = `At most ${MAX_SOURCES} sources; toggle one off first.`;
      update(t.maze);
    }
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const u = cellAt(event);
    if (u === null) return;
    event.preventDefault();
    plot.querySelector<SVGSVGElement>("svg")?.focus({ preventScroll: true });
    cursor = u;
    if (tool === "wall") {
      painting = !maze.wall[u];
      lastPainted = u;
      note = "";
      update(setWall(maze, u, painting));
      plot.setPointerCapture(event.pointerId);
    } else apply(u);
  };
  const onMove = (event: PointerEvent) => {
    const u = cellAt(event);
    if (u === null || (u === cursor && painting === null)) return;
    cursor = u;
    if (painting !== null && u !== lastPainted) {
      lastPainted = u;
      update(setWall(maze, u, painting));
    } else {
      note = "";
      frame.schedule();
    }
  };
  const onUp = () => {
    painting = null;
    lastPainted = -1;
  };

  const onKey = (event: KeyboardEvent) => {
    if (!(event.target as Element).closest?.(".maze-bfs-svg")) return;
    const r = Math.floor(cursor / maze.w);
    const c = cursor % maze.w;
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (event.key in moves) {
      event.preventDefault();
      const [dr, dc] = moves[event.key];
      const nr = Math.min(maze.h - 1, Math.max(0, r + dr));
      const nc = Math.min(maze.w - 1, Math.max(0, c + dc));
      cursor = nr * maze.w + nc;
      note = "";
      frame.schedule();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      apply(cursor);
    }
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    note = "";
    if (b.name === "tool") {
      tool = b.value as Tool;
      frame.schedule();
    } else if (b.name === "clear") update({ ...maze, wall: maze.wall.map(() => false) });
    else if (b.name === "reset") {
      maze = parse(START);
      search = bfs(maze);
      cursor = farthest(maze, search);
      frame.schedule();
    }
  };

  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();

  return () => {
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onClick);
    frame.cancel();
  };
}

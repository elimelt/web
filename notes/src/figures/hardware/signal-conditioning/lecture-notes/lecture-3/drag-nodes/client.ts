// Browser side: drag a dot, or move it with the arrow keys.

import { define, eachFrame, part } from "#lib/figure.ts";
import type { Point } from "#lib/schematic.ts";
import { FIRST, LAYOUTS, drop, keep, type Layout, type NetName } from "./model.ts";
import { says, scene } from "./render.ts";

define("drag-nodes", (root) => {
  const name = root.dataset.net as NetName;
  const drawing = part(root, "drawing");
  let layout: Layout = LAYOUTS[name][FIRST[name]];
  let coloured = false;
  let held: string | null = null;
  let offset: Point = [0, 0];
  let run = 0;

  const draw = eachFrame(() => {
    const id = document.activeElement?.getAttribute("data-dot");
    const focused = id && drawing.contains(document.activeElement);
    drawing.innerHTML = scene(name, layout, coloured);
    if (focused) drawing.querySelector<SVGElement>(`[data-dot="${id}"]`)?.focus({ preventScroll: true });
    root.classList.toggle("dn-holding", held !== null);
  });
  const tell = (moved = true): void => {
    part(root, "says").textContent = says(name, layout, moved);
  };

  const point = (event: PointerEvent): Point => {
    const svg = drawing.querySelector("svg")!;
    const box = svg.getBoundingClientRect();
    const [, , w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    return [((event.clientX - box.left) / box.width) * w, ((event.clientY - box.top) / box.height) * h];
  };
  drawing.addEventListener("pointerdown", (event) => {
    const dot = (event.target as Element).closest<SVGElement>("[data-dot]");
    if (!dot) return;
    run++;
    held = dot.getAttribute("data-dot")!;
    const [x, y] = point(event);
    offset = [layout[held][0] - x, layout[held][1] - y];
    drawing.setPointerCapture(event.pointerId);
    event.preventDefault();
    dot.focus({ preventScroll: true });
    draw();
  });
  drawing.addEventListener("pointermove", (event) => {
    if (!held) return;
    const [x, y] = point(event);
    layout = { ...layout, [held]: keep([x + offset[0], y + offset[1]]) };
    draw();
  });
  const release = (): void => {
    if (!held) return;
    layout = drop(layout, held);
    held = null;
    tell();
    draw();
  };
  drawing.addEventListener("pointerup", release);
  drawing.addEventListener("pointercancel", release);
  drawing.addEventListener("keydown", (event) => {
    const id = (event.target as Element).getAttribute("data-dot");
    const step = ({ ArrowRight: [10, 0], ArrowLeft: [-10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] } as Record<string, Point>)[event.key];
    if (!id || !step) return;
    event.preventDefault();
    run++;
    layout = drop({ ...layout, [id]: keep([layout[id][0] + step[0], layout[id][1] + step[1]]) }, id, 8);
    tell();
    draw();
  });

  /** The dots glide to a layout named in the text. */
  function glide(to: Layout): void {
    const mine = ++run;
    const from = layout;
    const start = performance.now();
    const end = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 700;
    const step = (now: number): void => {
      if (mine !== run) return;
      const t = end ? Math.min(1, Math.max(0, (now - start) / end)) : 1;
      const k = t * t * (3 - 2 * t);
      layout = t === 1 ? to : Object.fromEntries(Object.keys(to).map((id) => [id, [from[id][0] + (to[id][0] - from[id][0]) * k, from[id][1] + (to[id][1] - from[id][1]) * k] as const]));
      draw();
      if (t < 1) requestAnimationFrame(step);
      else tell();
    };
    requestAnimationFrame(step);
  }

  return {
    apply: (what) => {
      for (const word of what.split(" ")) {
        if (word === "colour") coloured = true;
        else if (LAYOUTS[name][word]) glide(LAYOUTS[name][word]);
      }
      draw();
    },
    target: () => drawing,
  };
});

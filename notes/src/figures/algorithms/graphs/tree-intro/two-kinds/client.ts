// Browser side: two dots are picked by click, drag or keyboard, and the line
// between them appears or goes.

import { define, part } from "#lib/figure.ts";
import { START, lineOf, parse, toggle, type Line } from "./model.ts";
import { AT, dotLabel, linesSvg, rows, sum, verdict } from "./render.ts";

define("tree-two-kinds", (root) => {
  const svg = root.querySelector("svg")!;
  const rubber = part(root, "rubber") as unknown as SVGLineElement;
  let lines: Line[] = START;
  let picked: string | null = null;
  let held: string | null = null;
  let dragged = false;

  const dotAt = (el: Element | null) => el?.closest<SVGElement>("[data-dot]")?.dataset.dot ?? null;

  const draw = () => {
    part(root, "lines").innerHTML = linesSvg(lines);
    part(root, "rows").innerHTML = rows(lines);
    part(root, "sum").textContent = sum(lines);
    part(root, "verdict").textContent = verdict(lines);
    for (const el of root.querySelectorAll<SVGElement>("[data-dot]")) {
      el.setAttribute("aria-pressed", String(el.dataset.dot === picked));
      el.setAttribute("aria-label", dotLabel(lines, el.dataset.dot!));
    }
  };
  const pick = (dot: string) => {
    if (picked && picked !== dot) lines = toggle(lines, lineOf(picked, dot));
    picked = picked ? null : dot;
    draw();
  };

  for (const el of root.querySelectorAll("[data-dot]")) el.setAttribute("tabindex", "0");

  svg.addEventListener("click", (event) => {
    // The click that ends a drag has done its work already.
    if (dragged) {
      dragged = false;
      return;
    }
    const target = event.target as Element;
    const dot = dotAt(target);
    if (dot) return pick(dot);
    const line = target.closest<SVGElement>("[data-line]")?.dataset.line;
    if (line && !picked) lines = toggle(lines, line);
    picked = null;
    draw();
  });
  svg.addEventListener("keydown", (event) => {
    const dot = dotAt(event.target as Element);
    if (event.key === "Escape" && picked) picked = null;
    else if (dot && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      return pick(dot);
    } else return;
    draw();
  });

  svg.addEventListener("pointerdown", (event) => {
    dragged = false;
    held = event.button ? null : dotAt(event.target as Element);
  });
  svg.addEventListener("pointermove", (event) => {
    if (!held) return;
    const box = svg.getBoundingClientRect();
    const scale = 320 / box.width;
    const [x1, y1] = AT[held];
    const [x2, y2] = [(event.clientX - box.left) * scale, (event.clientY - box.top) * scale];
    // A finger that only taps still moves a little.
    if (!dragged && Math.hypot(x2 - x1, y2 - y1) < 26) return;
    if (!dragged) svg.setPointerCapture(event.pointerId);
    dragged = true;
    for (const [k, v] of Object.entries({ x1, y1, x2, y2, visibility: "visible" })) rubber.setAttribute(k, String(v));
  });
  const drop = (event: PointerEvent) => {
    rubber.setAttribute("visibility", "hidden");
    const from = held;
    held = null;
    if (!from || !dragged || event.type === "pointercancel") return;
    const to = dotAt(document.elementFromPoint(event.clientX, event.clientY));
    picked = null;
    if (to && to !== from) lines = toggle(lines, lineOf(from, to));
    draw();
  };
  svg.addEventListener("pointerup", drop);
  svg.addEventListener("pointercancel", drop);

  root.classList.add("tk-live");
  return {
    /** The lines to draw, in order: "ab bc ac". */
    apply(state) {
      lines = parse(state);
      picked = null;
      draw();
    },
  };
});

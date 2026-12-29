import { define, part } from "#lib/figure.ts";
import { LAST, s, said, START, value } from "./render.ts";
import { px } from "../draw.ts";
import type { Sig } from "../circuit.ts";

define("wave-cursor", (root) => {
  const svg = root.querySelector("svg")!;
  const cursor = part(root, "cursor");
  let t = START;
  // The cursor stands between edges, where every wire has one value.
  const put = (to: number) => {
    t = Math.min(LAST, Math.max(0.5, Math.floor(to) + 0.5));
    cursor.setAttribute("transform", `translate(${px(s.x(t))} 0)`);
    cursor.querySelector("text")!.textContent = t.toFixed(1);
    for (const v of root.querySelectorAll<SVGTextElement>(".wc-val")) v.textContent = value(v.dataset.row as Sig | "w", t);
    svg.setAttribute("aria-valuenow", String(t));
    svg.setAttribute("aria-valuetext", said(t));
  };
  const toPointer = (e: PointerEvent) => {
    const box = svg.getBoundingClientRect();
    if (!box.width) return;
    const at = ((e.clientX - box.left) / box.width) * 480;
    put(((at - s.x(0)) / (s.x(24) - s.x(0))) * 24);
  };
  svg.addEventListener("pointerdown", (e) => {
    svg.setPointerCapture(e.pointerId);
    toPointer(e);
  });
  svg.addEventListener("pointermove", (e) => {
    if (svg.hasPointerCapture?.(e.pointerId)) toPointer(e);
  });
  svg.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 }[e.key];
    if (e.key === "Home") put(0);
    else if (e.key === "End") put(LAST);
    else if (step) put(t + step);
    else return;
    e.preventDefault();
  });
  return { apply: (state) => put(Number(state)) };
});

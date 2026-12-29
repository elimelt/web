// Drag either end of a transaction, or move it with the arrow keys.

import { define, part } from "#lib/figure.ts";
import { known, move, START, whos } from "./model.ts";
import { graphHtml, pct, placeText, saysHtml, verdictHtml } from "./render.ts";

define("mvcc-go-round", (root) => {
  let order = START;
  let held = "";
  const plot = part(root, "plot");

  const draw = () => {
    for (const b of root.querySelectorAll<HTMLElement>("[data-end]")) {
      const i = order.indexOf(b.dataset.end!);
      b.style.left = pct(i);
      b.setAttribute("aria-valuenow", String(i + 1));
      b.setAttribute("aria-valuetext", placeText(order, b.dataset.end!));
    }
    for (const w of whos) {
      const bar = root.querySelector<HTMLElement>(`[data-bar="${w}"]`)!;
      bar.style.left = pct(order.indexOf(w));
      bar.style.right = `calc(100% - ${pct(order.indexOf(w.toLowerCase()))})`;
      root.querySelector(`[data-says="${w}"]`)!.textContent = saysHtml(order, w);
    }
    part(root, "graph").innerHTML = graphHtml(order);
    part(root, "verdict").innerHTML = verdictHtml(order);
  };
  const put = (end: string, to: number) => {
    const next = move(order, end, to);
    if (next === order) return;
    order = next;
    draw();
  };

  plot.addEventListener("pointerdown", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-end]");
    if (!b) return;
    held = b.dataset.end!;
    b.setPointerCapture(event.pointerId);
  });
  plot.addEventListener("pointermove", (event) => {
    const r = plot.getBoundingClientRect();
    if (held && r.width) put(held, Math.max(0, Math.min(5, Math.floor((6 * (event.clientX - r.left)) / r.width))));
  });
  for (const stop of ["pointerup", "pointercancel"]) plot.addEventListener(stop, () => (held = ""));
  plot.addEventListener("keydown", (event) => {
    const end = (event.target as HTMLElement).dataset.end;
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!end || !step) return;
    event.preventDefault();
    put(end, order.indexOf(end) + step);
  });
  draw();
  return {
    apply: (state) => {
      if (!known(state)) return;
      order = state;
      draw();
    },
  };
});

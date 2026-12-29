// Browser side: the four cuts are dragged, or moved with the arrow keys.

import { define, enable, part } from "#lib/figure.ts";
import { EVEN, LAYERS, lowest, move } from "./model.ts";
import { columnsHtml, layersHtml, place, saysHtml } from "./render.ts";

define("step-cuts", (root) => {
  const row = part(root, "row");
  const handles = [...root.querySelectorAll<HTMLButtonElement>("[data-cut]")];
  let cuts = [...EVEN];
  let held = -1;

  const draw = () => {
    part(root, "columns").innerHTML = columnsHtml(cuts);
    part(root, "layers").innerHTML = layersHtml(cuts);
    part(root, "kept").hidden = cuts.at(-1) === LAYERS;
    part(root, "says").innerHTML = saysHtml(cuts);
    handles.forEach((h, i) => {
      h.style.left = `${(cuts[i] / LAYERS) * 100}%`;
      h.setAttribute("aria-valuenow", String(cuts[i]));
      h.setAttribute("aria-valuetext", place(cuts[i]));
    });
  };
  const to = (i: number, where: number) => {
    const next = move(cuts, i, where);
    if (next[i] === cuts[i]) return;
    cuts = next;
    draw();
  };

  enable(root);
  handles.forEach((h, i) => {
    h.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      held = i;
      h.setPointerCapture(event.pointerId);
    });
    h.addEventListener("pointermove", (event) => {
      if (held !== i) return;
      const box = row.getBoundingClientRect();
      to(i, Math.round(((event.clientX - box.left) / box.width) * LAYERS));
    });
    for (const end of ["pointerup", "pointercancel"] as const) h.addEventListener(end, () => (held = -1));
    h.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -LAYERS, End: LAYERS }[event.key];
      if (!step) return;
      event.preventDefault();
      to(i, cuts[i] + step);
    });
  });
  return {
    /** "even", "best", or four layer numbers. */
    apply(state) {
      cuts = state === "even" ? [...EVEN] : state === "best" ? lowest(4) : state.split(",").map(Number);
      draw();
    },
  };
});

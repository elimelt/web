// Browser side: the columns are drawn by dragging, or set one at a time from the keyboard.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SHAPES, TOP, VALUES } from "./model.ts";
import { panels, spoken } from "./render.ts";

define("pb-clt-draw", (root) => {
  const strip = part(root, "strip");
  const columns = Array.from({ length: VALUES }, (_, i) => part(root, `column-${i}`));
  let weights = [...SHAPES.humps];

  const sums = eachFrame(() =>
    panels(weights).forEach((p, i) => {
      part(root, `sum-${i}`).setAttribute("d", p.path);
      part(root, `plot-${i}`).setAttribute("aria-label", p.label);
      part(root, `gap-${i}`).textContent = p.gap;
    }),
  );
  const show = () => {
    columns.forEach((c, i) => {
      part(root, `bar-${i}`).style.height = `${(weights[i] / TOP) * 100}%`;
      c.setAttribute("aria-valuenow", `${weights[i]}`);
      c.setAttribute("aria-valuetext", spoken(weights[i], i, weights));
    });
    sums();
  };
  const shape = (next: readonly number[]) => {
    weights = [...next];
    show();
  };

  /** The last place the pointer was, so that a fast stroke leaves no column out. */
  let last: [number, number] | null = null;
  const at = (e: PointerEvent): [number, number] => {
    const box = strip.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * VALUES);
    const w = Math.round((1 - (e.clientY - box.top) / box.height) * TOP);
    return [Math.min(VALUES - 1, Math.max(0, i)), Math.min(TOP, Math.max(0, w))];
  };
  const stroke = (e: PointerEvent) => {
    const [i, w] = at(e);
    const [j, v] = last ?? [i, w];
    for (let k = Math.min(i, j); k <= Math.max(i, j); k++) weights[k] = i === j ? w : Math.round(v + ((w - v) * (k - j)) / (i - j));
    last = [i, w];
    show();
  };
  strip.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    strip.setPointerCapture(e.pointerId);
    last = null;
    stroke(e);
    e.preventDefault();
    columns[at(e)[0]].focus({ preventScroll: true });
  });
  strip.addEventListener("pointermove", (e) => {
    if (strip.hasPointerCapture(e.pointerId)) stroke(e);
  });

  columns.forEach((c, i) => {
    c.tabIndex = i ? -1 : 0;
    c.addEventListener("focus", () => columns.forEach((o) => (o.tabIndex = o === c ? 0 : -1)));
    c.addEventListener("keydown", (e) => {
      const change = { ArrowUp: 1, ArrowDown: -1, PageUp: 5, PageDown: -5, Home: -TOP, End: TOP }[e.key];
      const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (change) {
        weights[i] = Math.min(TOP, Math.max(0, weights[i] + change));
        show();
      } else if (move) columns[Math.min(VALUES - 1, Math.max(0, i + move))].focus();
      else return;
      e.preventDefault();
    });
  });
  for (const b of root.querySelectorAll<HTMLButtonElement>("[data-shape]")) b.addEventListener("click", () => shape(SHAPES[b.dataset.shape!]));
  enable(root);
  root.classList.add("cd-live");
  return {
    /** The name of a ready-made shape. */
    apply: (state) => shape(SHAPES[state] ?? SHAPES.humps),
  };
});

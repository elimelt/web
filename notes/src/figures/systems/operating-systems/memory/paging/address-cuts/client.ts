// Browser side: cuts dragged with a pointer or moved with the arrow keys.

import { define, enable, part } from "#lib/figure.ts";
import { BITS, addCut, moveCut } from "./model.ts";
import { START, billHtml, dotHtml, places, rulerHtml } from "./render.ts";

define("address-cuts", (root) => {
  const ruler = part(root, "ruler");
  let cuts = START;
  let held = -1;
  let last = 0;

  const draw = (focus?: number) => {
    ruler.innerHTML = rulerHtml(cuts, true);
    part(root, "bill").innerHTML = billHtml(cuts);
    part(root, "dot").innerHTML = dotHtml(cuts);
    part<HTMLButtonElement>(root, "fewer").disabled = cuts.length === 0;
    part<HTMLButtonElement>(root, "more").disabled = addCut(cuts) === cuts;
    if (focus !== undefined) ruler.querySelector<HTMLElement>(`[data-cut="${focus}"]`)?.focus({ preventScroll: true });
  };
  const place = (clientX: number): number => {
    const r = ruler.getBoundingClientRect();
    return Math.round(((clientX - r.left) / r.width) * BITS);
  };
  const remove = (i: number) => {
    cuts = cuts.filter((_, k) => k !== i);
    last = Math.max(0, i - 1);
  };

  ruler.addEventListener("pointerdown", (event) => {
    if (event.button || !cuts.length) return;
    event.preventDefault();
    const to = place(event.clientX);
    // The nearest cut comes along.
    held = cuts.reduce((a, c, i) => (Math.abs(c - to) < Math.abs(cuts[a] - to) ? i : a), 0);
    last = held;
    ruler.setPointerCapture(event.pointerId);
    cuts = moveCut(cuts, held, to);
    draw(held);
  });
  ruler.addEventListener("pointermove", (event) => {
    if (held < 0) return;
    cuts = moveCut(cuts, held, place(event.clientX));
    draw(held);
  });
  for (const end of ["pointerup", "pointercancel"]) ruler.addEventListener(end, () => (held = -1));
  ruler.addEventListener("keydown", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-cut]");
    if (!el) return;
    const i = Number(el.dataset.cut);
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -BITS, End: BITS }[event.key];
    if (step) cuts = moveCut(cuts, i, cuts[i] + step);
    else if (event.key === "Delete" || event.key === "Backspace") remove(i);
    else return;
    event.preventDefault();
    draw(step ? i : last);
  });
  ruler.addEventListener("focusin", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-cut]");
    if (el) last = Number(el.dataset.cut);
  });

  enable(root);
  part(root, "more").addEventListener("click", () => {
    cuts = addCut(cuts);
    draw();
  });
  part(root, "fewer").addEventListener("click", () => {
    remove(Math.min(last, cuts.length - 1));
    draw();
  });
  draw();
  return {
    /** Group sizes, as in "9 9 9 9". */
    apply(state) {
      cuts = places(state.split(" ").map(Number));
      draw();
    },
  };
});

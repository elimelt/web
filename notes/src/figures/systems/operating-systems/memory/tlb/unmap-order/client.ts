// Browser side: the steps are dragged, by their handle on a touch screen, or
// moved with the arrow keys; every change searches the interleavings again.

import { define, part } from "#lib/figure.ts";
import { FIRST, STEPS, check, move, permutations, type Step } from "./model.ts";
import { runHtml, statusHtml, stepLabel, stepsHtml } from "./render.ts";

define("tlb-unmap-order", (root) => {
  const list = part(root, "steps");
  const safeOrders = permutations(STEPS).filter((o) => check(o).safe).length;
  const found = new Set<string>();
  let order: Step[] = [...FIRST];
  let held: Step | null = null;

  const item = (id: Step) => list.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
  const draw = (focus?: Step) => {
    // The same elements move, so a drag or the focus on one carries on.
    order.forEach((id, i) => {
      const el = item(id);
      if (list.children[i] !== el) list.insertBefore(el, list.children[i]);
      el.classList.toggle("uo-held", id === held);
      el.setAttribute("aria-label", stepLabel(order, i));
    });
    if (focus) item(focus).focus({ preventScroll: true });
    const v = check(order);
    if (v.safe) found.add(order.join(" "));
    part(root, "run").innerHTML = runHtml(v);
    part(root, "status").innerHTML = statusHtml(v, safeOrders - found.size);
  };

  list.innerHTML = stepsHtml(order, true);
  draw();

  list.addEventListener("pointerdown", (event) => {
    const target = event.target as Element;
    const el = target.closest<HTMLElement>("[data-id]");
    if (!el || event.button || (event.pointerType === "touch" && !target.closest("i"))) return;
    event.preventDefault();
    held = el.dataset.id as Step;
    list.setPointerCapture(event.pointerId);
    draw(held);
  });
  list.addEventListener("pointermove", (event) => {
    if (!held) return;
    const from = order.indexOf(held);
    const over = order.findIndex((id) => {
      const r = item(id).getBoundingClientRect();
      return event.clientY >= r.top && event.clientY <= r.bottom;
    });
    if (over < 0 || over === from) return;
    order = move(order, held, over);
    draw(held);
  });
  const drop = () => {
    if (!held) return;
    const id = held;
    held = null;
    draw(id);
  };
  list.addEventListener("pointerup", drop);
  list.addEventListener("pointercancel", drop);
  list.addEventListener("keydown", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-id]");
    const by = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
    if (!el || !by) return;
    event.preventDefault();
    const id = el.dataset.id as Step;
    order = move(order, id, order.indexOf(id) + by);
    draw(id);
  });

  return {
    /** An order, as in "clear flush send free wait". */
    apply(state) {
      order = state.split(" ") as Step[];
      draw();
    },
  };
});

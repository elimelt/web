// Browser side: press two slices to exchange their GPUs, or move the boundary
// between two documents and choose an assignment.

import { define, enable, part } from "#lib/figure.ts";
import { FAIR, S, dealt, outcome, ownersOf, trade, type Deal, type Outcome } from "./model.ts";
import { bars, docsLabel, rowLabels, sliceLabel, triangle, verdict } from "./render.ts";

define("cp-deal", (root) => {
  const show = (o: Outcome, boundary: number) => {
    part(root, "draw").innerHTML = triangle(o, boundary);
    part(root, "bars").innerHTML = bars(o);
    const v = verdict(o);
    if (part(root, "verdict").innerHTML !== v) part(root, "verdict").innerHTML = v;
  };
  enable(root);

  if (root.dataset.docs !== undefined) {
    const where = part<HTMLInputElement>(root, "boundary");
    const radios = [...root.querySelectorAll<HTMLInputElement>('[name="deal"]')];
    const draw = () => {
      const boundary = Number(where.value);
      const kind = radios.find((r) => r.checked)!.value as Deal;
      const o = outcome(dealt(kind, boundary), boundary, kind);
      where.setAttribute("aria-valuetext", docsLabel(boundary));
      part(root, "where").textContent = docsLabel(boundary);
      part(root, "labels").innerHTML = rowLabels(o);
      show(o, boundary);
    };
    root.addEventListener("input", draw);
    return {
      /** "40 docs": the boundary, then the deal. */
      apply(state) {
        const [boundary, deal] = state.split(" ");
        where.value = boundary;
        for (const r of radios) r.checked = r.value === deal;
        draw();
      },
    };
  }

  let slices = FAIR;
  let held: number | null = null;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-slice]")];
  const draw = () => {
    buttons.forEach((b, i) => {
      b.className = `cp-tag cp-${slices[i]}`;
      b.textContent = slices[i];
      b.setAttribute("aria-pressed", String(held === i));
      b.setAttribute("aria-label", sliceLabel(slices, i, held));
    });
    show(outcome(ownersOf(slices)), S);
  };
  const press = (i: number) => {
    if (held === null) held = i;
    else {
      slices = trade(slices, held, i);
      held = null;
    }
    draw();
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-slice]");
    if (b) press(Number(b.dataset.slice));
  });
  // A slice can be pressed in the drawing too, where it is larger.
  part(root, "draw").addEventListener("click", (event) => {
    const box = part(root, "draw").getBoundingClientRect();
    press(Math.min(7, Math.max(0, Math.floor(((event.clientY - box.top) / box.height) * 8))));
  });
  root.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || held === null) return;
    held = null;
    draw();
  });
  return {
    apply(state) {
      slices = state;
      held = null;
      draw();
    },
  };
});

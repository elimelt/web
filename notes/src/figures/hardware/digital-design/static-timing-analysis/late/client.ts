// Browser side: pressing an input flips it in the settled circuit, and every
// edge of y that follows stays on the axis.

import { define, enable, part } from "#lib/figure.ts";
import { CHANGES, INPUTS, key, type Bit, type Input, type Inputs } from "./model.ts";
import { opening, readout, svg } from "./render.ts";

define("sta-late", (root) => {
  const drawing = part(root, "drawing");
  const all = part<HTMLButtonElement>(root, "all");
  let view = opening();

  const draw = (moving: boolean) => {
    const held = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-input]");
    const back = held && root.contains(held) ? held.dataset.input : null;
    drawing.innerHTML = svg(view, true);
    drawing.classList.toggle("sl-moving", moving);
    part(root, "readout").innerHTML = readout(view);
    all.disabled = view.tried.size === CHANGES.length;
    if (back) drawing.querySelector<SVGGElement>(`[data-input="${back}"]`)?.focus();
  };
  const go = (from: Inputs, to: Inputs) => {
    const tried = new Set(view.tried);
    tried.add(key(from) + key(to));
    view = { last: { from, to }, tried, all: false };
    draw(true);
  };
  const flip = (i: Input) => go(view.last.to, { ...view.last.to, [i]: (1 - view.last.to[i]) as Bit });
  const pinOf = (event: Event) => (event.target as Element).closest<SVGGElement>("[data-input]")?.dataset.input as Input | undefined;

  drawing.addEventListener("click", (event) => {
    const i = pinOf(event);
    if (i) flip(i);
  });
  drawing.addEventListener("keydown", (event) => {
    const i = pinOf(event);
    if (!i || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    flip(i);
  });
  const tryAll = () => {
    view = { last: view.last, tried: new Set(CHANGES.map((c) => key(c.from) + key(c.to))), all: true };
    draw(false);
  };
  all.addEventListener("click", tryAll);
  enable(root);
  draw(false);

  return {
    /** "all": every change. */
    apply: tryAll,
  };
});

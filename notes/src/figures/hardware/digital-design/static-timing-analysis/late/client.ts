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
    all.hidden = view.tried.size === CHANGES.length;
    if (back) drawing.querySelector<SVGGElement>(`[data-input="${back}"]`)?.focus();
  };
  const go = (from: Inputs, to: Inputs, sLate = 0) => {
    const tried = new Set(view.tried);
    if (!sLate) tried.add(key(from) + key(to));
    view = { last: { from, to, sLate }, tried, all: false };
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
    view = { last: { ...view.last, sLate: 0 }, tried: new Set(CHANGES.map((c) => key(c.from) + key(c.to))), all: true };
    draw(false);
  };
  all.addEventListener("click", tryAll);
  enable(root);
  draw(false);

  return {
    /** "all", or before>after with an optional @ns by which s is late: "011>110@3.5". */
    apply(state) {
      if (state === "all") return tryAll();
      const [change, late] = state.split("@");
      const [from, to] = change.split(">").map((bits) => Object.fromEntries(INPUTS.map((i, n) => [i, Number(bits[n])])) as unknown as Inputs);
      go(from, to, Number(late ?? 0));
    },
  };
});

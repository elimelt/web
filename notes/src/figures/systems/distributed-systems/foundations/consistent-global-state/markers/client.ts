// One handle says which process begins the snapshot and when. Markers, the
// cut and the sum follow from it.

import { define, enable, part } from "#lib/figure.ts";
import { SIZES, drawing, glide, pointAt } from "../draw.ts";
import { OPENING, SLOTS, STRAIGHTEN, gripAt, gripLabel, sumHtml, take, viewOf, type Choice } from "./render.ts";

define("cut-by-markers", (root) => {
  const svgs = SIZES.map((z) => ({ z, svg: root.querySelector<SVGSVGElement>(`.cg-${z.name}`)! }));
  const button = part<HTMLButtonElement>(root, "straight");
  const apart = part<HTMLInputElement>(root, "apart");
  let now: Choice = { ...OPENING };
  let straight = false;
  let held = false;
  let stop = () => {};

  const draw = (mix = straight ? 1 : 0) => {
    const v = viewOf(take(now), mix);
    for (const { z, svg } of svgs) {
      svg.querySelector(".cg-ink")!.innerHTML = drawing(z, v);
      const g = svg.querySelector(".cg-grip")!;
      g.setAttribute("transform", gripAt(z, v, now));
      g.setAttribute("aria-valuenow", `${now.slot}`);
      g.setAttribute("aria-valuetext", gripLabel(now));
    }
  };
  const words = () => {
    part(root, "sum").innerHTML = sumHtml(take(now), straight);
    button.textContent = STRAIGHTEN[Number(straight)];
  };
  const pull = (to: boolean) => {
    if (to === straight) return;
    straight = to;
    stop();
    stop = glide((t) => draw(to ? t : 1 - t));
    words();
  };
  const set = (next: Partial<Choice>) => {
    stop();
    straight = false;
    now = { ...now, ...next };
    now.slot = Math.max(0, Math.min(SLOTS, now.slot));
    now.p = Math.max(0, Math.min(2, now.p));
    draw();
    words();
  };

  for (const { z, svg } of svgs) {
    svg.querySelector(".cg-grip")!.setAttribute("tabindex", "0");
    const follow = (event: PointerEvent) => {
      const at = pointAt(svg, z, event);
      set({ p: at.p, slot: at.slot + 0.5 });
    };
    svg.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      if (straight) return pull(false);
      held = true;
      svg.setPointerCapture(event.pointerId);
      if (!(event.target as Element).closest(".cg-grip")) follow(event);
    });
    svg.addEventListener("pointermove", (event) => {
      if (held) follow(event);
    });
    for (const type of ["pointerup", "pointercancel"] as const) svg.addEventListener(type, () => (held = false));
    svg.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
      if (!step || !(event.target as Element).closest(".cg-grip")) return;
      event.preventDefault();
      set({ p: now.p + step[0], slot: now.slot + step[1] });
    });
  }
  button.addEventListener("click", () => pull(!straight));
  apart.addEventListener("change", () => set({ inOrder: !apart.checked }));
  enable(root);
  return {
    /** "P2 7": begun by P2 after 7 events; "apart" gives markers their own connection, "straight" pulls the cut. */
    apply(state) {
      const m = state.match(/P(\d) (\d+)/);
      const inOrder = !state.includes("apart");
      apart.checked = !inOrder;
      set({ ...(m ? { p: Number(m[1]) - 1, slot: Number(m[2]) } : { p: OPENING.p, slot: OPENING.slot }), inOrder });
      if (state.includes("straight")) pull(true);
    },
  };
});

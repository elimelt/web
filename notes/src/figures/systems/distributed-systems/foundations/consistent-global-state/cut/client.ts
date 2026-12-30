// The three handles can be dragged or moved with the arrow keys, and the cut
// they make can be pulled straight by putting the run's events in another order.

import { define, enable, part } from "#lib/figure.ts";
import { LAST, SIZES, X, Y, drawing, glide, mixAll, pointAt } from "../draw.ts";
import { ASKED, STRAIGHTEN, gripLabel, slotOf, sumHtml, viewAt } from "./render.ts";
import { RECORDED } from "../run.ts";

define("cut-by-hand", (root) => {
  const svgs = SIZES.map((z) => ({ z, svg: root.querySelector<SVGSVGElement>(`.cg-${z.name}`)! }));
  const button = part<HTMLButtonElement>(root, "straight");
  let line = [...ASKED];
  let straight = false;
  let held: number | null = null;
  let stop = () => {};

  const draw = (mix = straight ? 1 : 0) => {
    const [bent, pulled] = [viewAt(line), viewAt(line, true)];
    const v = { ...bent, at: bent.at.map((a, p) => mixAll(a, pulled.at[p], mix)), line: mixAll(bent.line, pulled.line, mix) };
    for (const { z, svg } of svgs) {
      svg.querySelector(".cg-ink")!.innerHTML = drawing(z, v);
      for (const g of svg.querySelectorAll<SVGGElement>(".cg-grip")) {
        const p = Number(g.dataset.p);
        g.setAttribute("transform", `translate(${X(z, v.line[p]).toFixed(1)} ${Y(z, p)})`);
        g.setAttribute("aria-valuenow", `${v.cut[p]}`);
        g.setAttribute("aria-valuetext", gripLabel(v, p));
      }
    }
  };
  const words = () => {
    part(root, "sum").innerHTML = sumHtml(viewAt(line, straight), straight);
    button.textContent = STRAIGHTEN[Number(straight)];
  };
  const pull = (to: boolean) => {
    if (to === straight) return;
    straight = to;
    stop();
    stop = glide((t) => draw(to ? t : 1 - t));
    words();
  };
  const move = (p: number, slot: number) => {
    stop();
    straight = false;
    line[p] = Math.max(-0.5, Math.min(LAST + 0.5, slot));
    draw();
    words();
  };

  for (const { z, svg } of svgs) {
    for (const g of svg.querySelectorAll(".cg-grip")) g.setAttribute("tabindex", "0");
    svg.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      const grip = (event.target as Element).closest<SVGGElement>(".cg-grip");
      const at = pointAt(svg, z, event);
      held = grip ? Number(grip.dataset.p) : at.p;
      svg.setPointerCapture(event.pointerId);
      // From the straightened order a press only goes back; the places have moved.
      if (straight) {
        pull(false);
        held = null;
      } else if (!grip) move(held, at.slot);
    });
    svg.addEventListener("pointermove", (event) => {
      if (held !== null) move(held, pointAt(svg, z, event).slot);
    });
    for (const type of ["pointerup", "pointercancel"] as const) svg.addEventListener(type, () => (held = null));
    svg.addEventListener("keydown", (event) => {
      const g = (event.target as Element).closest<SVGGElement>(".cg-grip");
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      if (!g || !step) return;
      event.preventDefault();
      const p = Number(g.dataset.p);
      move(p, line[p] + step);
    });
  }
  button.addEventListener("click", () => pull(!straight));
  enable(root);
  return {
    /** "asked": the recorded answers; "later": P1 answers one event later; add " straight" to pull it. */
    apply(state) {
      const [which, pulled] = state.split(" ");
      stop();
      straight = false;
      line = [...ASKED];
      if (which === "later") line[0] = slotOf(RECORDED.naive.t[2]);
      draw();
      words();
      if (pulled) pull(true);
    },
  };
});

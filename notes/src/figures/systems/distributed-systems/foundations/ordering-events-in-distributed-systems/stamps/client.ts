import { define, eachFrame, part } from "#lib/figure.ts";
import { START, slide } from "../run/model.ts";
import { FRAMES } from "../run/draw.ts";
import { dragging, redraw } from "../run/drag.ts";
import { drawing, footHtml } from "./render.ts";

define("ordering-stamps", (root) => {
  const state = { pos: START, was: START, held: "", bare: new Set<string>() };
  const draw = () => {
    for (const name of ["page", "phone"] as const) redraw(root, name, drawing(FRAMES[name], state));
    const foot = footHtml(state.bare);
    if (part(root, "foot").innerHTML !== foot) part(root, "foot").innerHTML = foot;
  };
  const toggle = (e: Event) => {
    const to = (e.target as Element).closest<SVGElement>(".or-pill")?.dataset.to;
    if (!to) return;
    e.preventDefault();
    if (!state.bare.delete(to)) state.bare.add(to);
    draw();
  };
  dragging(root, state, eachFrame(draw));
  root.addEventListener("click", toggle);
  root.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") toggle(e);
  });
  return {
    /** "bare c" takes the number off the message to c; "d 0.05" moves event d; "all" is the start. */
    apply(to) {
      const [id, x] = to.split(" ");
      state.bare = new Set(id === "bare" ? [x] : []);
      state.pos = state.was = id === "bare" || id === "all" ? START : slide(START, id, Number(x));
      draw();
    },
  };
});

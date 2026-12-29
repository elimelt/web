import { define, eachFrame, part } from "#lib/figure.ts";
import { START, slide } from "../run/model.ts";
import { FRAMES } from "../run/draw.ts";
import { dragging, redraw } from "../run/drag.ts";
import { HELD, drawing, footHtml } from "./render.ts";

define("ordering-slide", (root) => {
  const state = { pos: START, was: START, held: HELD };
  let foot = HELD;
  const draw = () => {
    for (const name of ["page", "phone"] as const) redraw(root, name, drawing(FRAMES[name], state));
    if (foot !== state.held) part(root, "foot").innerHTML = footHtml((foot = state.held));
    part(root, "back").hidden = Object.keys(START).every((id) => Math.abs(state.pos[id] - START[id]) < 1e-9);
  };
  dragging(root, state, eachFrame(draw));
  part(root, "back").addEventListener("click", () => {
    state.pos = state.was = START;
    draw();
  });
  return {
    /** "d 0.05" puts event d at 0.05, starting from the run as first drawn. */
    apply(to) {
      const [id, x] = to.split(" ");
      state.held = id;
      state.was = START;
      state.pos = slide(START, id, Number(x));
      draw();
    },
  };
});

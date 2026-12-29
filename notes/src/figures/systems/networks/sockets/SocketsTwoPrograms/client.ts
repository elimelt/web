// Browser side: each button adds a letter to the order played so far, and the
// figure is drawn again from that order.

import { define } from "#lib/figure.ts";
import { can, play, type Act } from "./model.ts";
import { OPENING, body } from "./render.ts";

define("sockets-two-programs", (root) => {
  let acts = OPENING;
  const draw = (focus?: string) => {
    root.innerHTML = body(acts);
    if (focus) root.querySelector<HTMLButtonElement>(`button[value="${focus}"]`)?.focus({ preventScroll: true });
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[value]");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    if (b.value === "undo") acts = acts.slice(0, -1);
    else if (b.value === "clear") acts = "";
    else if (can(play(acts), b.value as Act)) acts += b.value;
    draw(b.value);
  });
  return {
    apply(state) {
      acts = state;
      draw();
    },
  };
});

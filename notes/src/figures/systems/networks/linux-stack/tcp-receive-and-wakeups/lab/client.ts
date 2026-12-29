// Browser side: a button adds a letter to the moves, a radio changes the flag,
// and all the moves are played again from the first.

import { define } from "#lib/figure.ts";
import { play, start, type Mode, type Move } from "./model.ts";
import { OPENING, barred, body } from "./render.ts";

define("ready-list-lab", (root) => {
  let { mode, moves } = OPENING;
  const draw = (focus?: string) => {
    root.innerHTML = body(mode, moves);
    if (focus) root.querySelector<HTMLElement>(`[value="${focus}"]`)?.focus({ preventScroll: true });
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[value]");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    if (b.value === "undo") moves = moves.slice(0, -1);
    else if (b.value === "clear") moves = "";
    else if (!barred(play(mode, moves).at(-1)?.after ?? start(mode), b.value as Move, moves)) moves += b.value;
    draw(b.value);
  });
  root.addEventListener("change", (event) => {
    mode = (event.target as HTMLInputElement).value as Mode;
    draw(mode);
  });
  return {
    /** "edge:awrw" */
    apply(state) {
      const [m, order] = state.split(":");
      mode = m as Mode;
      moves = order;
      draw();
    },
  };
});

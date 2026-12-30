// Redraws the time lines when the reader changes the number of warps or the loop.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SLOTS, type Loop, type Rule } from "./model.ts";
import { LOOPS, pane, type State } from "./render.ts";

define("warp-timeline", (root) => {
  const warps = part<HTMLInputElement>(root, "warps");
  const count = part<HTMLOutputElement>(root, "count");
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("button[name=loop]")];
  const panes = [...root.querySelectorAll<HTMLElement>("[data-part=stay], [data-part=turns]")];
  const state: State = { loop: root.dataset.loop as Loop, W: Number(root.dataset.warps) };

  const draw = eachFrame(() => {
    warps.value = count.value = String(state.W);
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === state.loop));
    for (const p of panes) p.innerHTML = pane(state, p.dataset.part as Rule);
  });
  warps.addEventListener("input", () => {
    state.W = Number(warps.value);
    draw();
  });
  for (const b of buttons)
    b.addEventListener("click", () => {
      state.loop = b.value as Loop;
      draw();
    });
  // A browser may have kept the slider's old place.
  warps.value = String(state.W);
  enable(root);

  return {
    /** "6", or "poly 9". */
    apply(to) {
      const [a, b] = to.split(" ");
      const loop = LOOPS.find(([k]) => k === a)?.[0];
      if (loop) state.loop = loop;
      state.W = Math.min(SLOTS, Math.max(1, Number(b ?? a)));
      draw();
    },
  };
});

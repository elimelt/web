// Browser side: a press on a cell changes what that core does in that beat;
// pointing at a beat, or tabbing to it, says why it waits.

import { define, part } from "#lib/figure.ts";
import { parse, press, type Trace } from "./model.ts";
import { OPENING, OPENING_BEAT, lanesHtml, sayHtml } from "./render.ts";

define("coherence-lanes", (root) => {
  const grid = part(root, "grid");
  const say = part(root, "say");
  const box = part<HTMLInputElement>(root, "withE");
  let trace: Trace = parse(OPENING).trace;
  let beat = OPENING_BEAT;

  const draw = () => {
    const at = document.activeElement as HTMLElement | null;
    const focus = at && grid.contains(at) ? `[data-core="${at.dataset.core}"][data-beat="${at.dataset.beat}"]` : null;
    grid.innerHTML = lanesHtml(trace, box.checked, beat, true);
    say.innerHTML = sayHtml(trace, box.checked, beat);
    if (focus) grid.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  const look = (i: number) => {
    if (i === beat) return;
    beat = i;
    grid.querySelectorAll("[data-col]").forEach((c, k) => c.classList.toggle("ln-at", k === beat));
    say.innerHTML = sayHtml(trace, box.checked, beat);
  };
  const column = (event: Event) => (event.target as Element).closest<HTMLElement>("[data-col]");

  box.disabled = false;
  draw();
  grid.addEventListener("click", (event) => {
    const col = column(event);
    if (!col) return;
    beat = Number(col.dataset.col);
    const b = (event.target as Element).closest<HTMLElement>("[data-core]");
    if (b) trace = press(trace, beat, Number(b.dataset.core) as 0 | 1);
    draw();
  });
  grid.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse" && column(event)) look(Number(column(event)!.dataset.col));
  });
  grid.addEventListener("focusin", (event) => column(event) && look(Number(column(event)!.dataset.col)));
  box.addEventListener("change", draw);

  return {
    /** A trace such as "0l0s-1l", with "!" at the end for no E and "@4" for the beat to explain. */
    apply(state) {
      const [text, at] = state.split("@");
      const next = parse(text);
      trace = next.trace;
      box.checked = next.withE;
      beat = at ? Number(at) - 1 : 0;
      draw();
    },
  };
});

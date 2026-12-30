// Browser side: choose another starting machine or switch a restriction, and draw the reach again.
import { define } from "#lib/figure.ts";
import { parse, start, type Change, type State } from "./model.ts";
import { render } from "./render.ts";

define("rb-reach", (root) => {
  let state: State = start;
  const show = (next: State, focus?: string) => {
    state = next;
    root.innerHTML = render(state);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  show(state);
  root.addEventListener("click", (event) => {
    const data = (event.target as Element).closest<HTMLButtonElement>("button")?.dataset ?? {};
    if (data.start) show({ ...state, start: data.start }, `[data-start="${data.start}"]`);
    if (data.change) {
      const c = data.change as Change;
      const on = state.on.includes(c) ? state.on.filter((x) => x !== c) : [...state.on, c];
      show({ ...state, on }, `[data-change="${c}"]`);
    }
  });
  return {
    apply: (text) => {
      const next = parse(text);
      if (next) show(next);
    },
  };
});

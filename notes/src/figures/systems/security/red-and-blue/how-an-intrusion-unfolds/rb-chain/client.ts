// Browser side: switch missing defences on, and choose how soon an alarm is acted on.
import { define } from "#lib/figure.ts";
import { DELAYS, parse, start, type Id, type State } from "./model.ts";
import { render } from "./render.ts";

define("rb-chain", (root) => {
  let state: State = start;
  const show = (next: State, focus?: string) => {
    state = next;
    root.innerHTML = render(next);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  show(state);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    const id = b.dataset.id as Id | undefined;
    if (id) {
      const on = state.on.includes(id) ? state.on.filter((x) => x !== id) : [...state.on, id];
      show({ ...state, on }, `[data-id="${id}"]`);
    } else if (b.dataset.delay) {
      show({ ...state, delay: DELAYS[Number(b.dataset.delay)] }, `[data-delay="${b.dataset.delay}"]`);
    }
  });
  return {
    apply: (text) => {
      const next = parse(text);
      if (next) show(next);
    },
    target: () => root.querySelector(".top"),
  };
});

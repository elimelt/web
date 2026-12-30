// Browser side: press an hour to switch between search and contain, or change one of the two assumptions.
import { define } from "#lib/figure.ts";
import { parse, start, type State } from "./model.ts";
import { render } from "./render.ts";

define("rb-evict", (root) => {
  let state: State = start;
  const show = (next: State, focus?: string) => {
    state = next;
    root.innerHTML = render(next);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  show(state);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("[data-hour]");
    if (!b) return;
    const hour = Number(b.dataset.hour);
    show({ ...state, plan: state.plan.map((a, i) => (i === hour ? (a === "L" ? "C" : "L") : a)) }, `[data-hour="${hour}"]`);
  });
  root.addEventListener("change", (event) => {
    const { name, value } = event.target as HTMLInputElement;
    if (name === "rb-evict-grow") show({ ...state, grow: Number(value) }, `[name="${name}"]:checked`);
    if (name === "rb-evict-pause") show({ ...state, pause: Number(value) }, `[name="${name}"]:checked`);
  });
  return {
    apply: (text) => {
      const next = parse(text);
      if (next) show(next);
    },
    target: () => root.querySelector("table"),
  };
});

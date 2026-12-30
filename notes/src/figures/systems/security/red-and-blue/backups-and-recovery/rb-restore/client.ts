// Browser side: how long the intruder stayed (slider, or a click on a day), what is kept, who can delete it.
import { define, eachFrame, part } from "#lib/figure.ts";
import { parse, start, type Guard, type Keep, type State } from "./model.ts";
import { calendar, render, stay, verdict } from "./render.ts";

define("rb-restore", (root) => {
  let state: State = start;
  root.innerHTML = render(state);
  const range = part<HTMLInputElement>(root, "stay");
  const draw = eachFrame(() => {
    part(root, "verdict").innerHTML = verdict(state);
    part(root, "calendar").innerHTML = calendar(state);
    part(root, "days").textContent = stay(state.stay);
    range.setAttribute("aria-valuetext", stay(state.stay));
    for (const b of root.querySelectorAll<HTMLButtonElement>(".opt")) b.setAttribute("aria-pressed", String(b.dataset.keep === state.keep || b.dataset.guard === state.guard));
  });
  const set = (next: State) => {
    state = next;
    range.value = String(next.stay);
    draw();
  };
  range.addEventListener("input", () => set({ ...state, stay: Number(range.value) }));
  root.addEventListener("click", (event) => {
    const el = (event.target as Element).closest<HTMLElement | SVGElement>("[data-age], .opt");
    if (!el) return;
    if (el.dataset.age) set({ ...state, stay: Math.min(Number(el.dataset.age), Number(range.max)) });
    else if (el.dataset.keep) set({ ...state, keep: el.dataset.keep as Keep });
    else if (el.dataset.guard) set({ ...state, guard: el.dataset.guard as Guard });
  });
  return {
    apply: (text) => {
      const next = parse(text);
      if (next) set(next);
    },
  };
});

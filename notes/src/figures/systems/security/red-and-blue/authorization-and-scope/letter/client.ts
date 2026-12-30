// Browser side: edit the letter and judge the steps again.
import { define } from "#lib/figure.ts";
import { flip, parse, type EditId } from "./model.ts";
import { render, type View } from "./render.ts";

define("rb-scope", (root) => {
  let view: View = { state: new Set() };
  const show = (next: View) => {
    view = next;
    root.innerHTML = render(view);
  };
  show(view);
  root.addEventListener("click", (event) => {
    const id = (event.target as Element).closest<HTMLButtonElement>("button[data-edit]")?.dataset.edit as EditId | undefined;
    if (!id) return;
    show({ state: flip(view.state, id), before: view.state, last: id });
    root.querySelector<HTMLElement>(`[data-edit="${id}"]`)?.focus({ preventScroll: true });
  });
  return {
    apply: (text) => {
      const state = parse(text);
      if (!state) return;
      // The last edit named is the one whose effect is shown.
      const last = [...state].at(-1);
      show(last ? { state, before: flip(state, last), last } : { state });
    },
    target: () => root.querySelector(".changed") ?? root.querySelector(".edit [role=status]"),
  };
});

// Browser side: open a step to see its log lines, its rule and what was changed.
import { define } from "#lib/figure.ts";
import { COUNT } from "./model.ts";
import { render } from "./render.ts";

define("rb-scorecard", (root) => {
  let open = 1;
  const show = (step: number) => {
    open = step;
    root.innerHTML = render(open);
  };
  show(open);
  root.addEventListener("click", (event) => {
    const at = event.target as Element;
    if (at.closest(".detail")) return;
    const step = Number(at.closest<HTMLElement>("li[data-step]")?.dataset.step);
    if (!step) return;
    show(step === open ? 0 : step);
    root.querySelector<HTMLElement>(`li[data-step="${step}"] button`)?.focus({ preventScroll: true });
  });
  return {
    apply: (state) => {
      const step = Number(state);
      if (step >= 1 && step <= COUNT) show(step);
    },
    target: () => root.querySelector("li.open"),
  };
});

// Browser side: press an hour to turn a look into a cut, or back.
import { define } from "#lib/figure.ts";
import { parse, start, type Act } from "./model.ts";
import { render } from "./render.ts";

define("rb-evict", (root) => {
  let plan: Act[] = start;
  const show = (next: Act[], focus?: string) => {
    plan = next;
    root.innerHTML = render(next);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  show(plan);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("[data-hour]");
    if (!b) return;
    const hour = Number(b.dataset.hour);
    show(plan.map((a, i) => (i === hour ? (a === "L" ? "C" : "L") : a)), `[data-hour="${hour}"]`);
  });
  return {
    apply: (text) => {
      const next = parse(text);
      if (next) show(next);
    },
    target: () => root.querySelector("table"),
  };
});

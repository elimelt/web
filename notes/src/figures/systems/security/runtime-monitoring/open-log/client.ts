// Browser side: pick a sensor and see its recorded log.
import { define } from "#lib/figure.ts";
import { parse, start, type Sensor, type State } from "./model.ts";
import { render } from "./render.ts";

define("open-log", (root) => {
  const show = (next: State, focus?: string) => {
    root.innerHTML = render(next);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  show(start);
  root.addEventListener("click", (event) => {
    const sensor = (event.target as Element).closest<HTMLButtonElement>("button")?.dataset.sensor as Sensor | undefined;
    if (sensor) show({ sensor }, `[data-sensor="${sensor}"]`);
  });
  return {
    apply: (text) => {
      const next = parse(text);
      if (next) show(next);
    },
    target: () => root.querySelector(".lit"),
  };
});

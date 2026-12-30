// Browser side: pick a sensor, mark what it will miss, then see its recorded log.
import { define } from "#lib/figure.ts";
import { named, parse, start, type Sensor, type State } from "./model.ts";
import { render } from "./render.ts";

define("open-log", (root) => {
  let state: State = start;
  // A sensor whose log has been seen is not asked about again.
  const seen = new Map<Sensor, State>([[start.sensor, start]]);
  const show = (next: State, focus?: string) => {
    state = next;
    if (next.shown) seen.set(next.sensor, { ...next, lit: undefined });
    root.innerHTML = render(next);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  show(state);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    const sensor = b.dataset.sensor as Sensor | undefined;
    if (sensor) {
      show(seen.get(sensor) ?? { sensor, shown: false, misses: [], guessed: false }, `[data-sensor="${sensor}"]`);
    } else if (b.dataset.way) {
      const i = Number(b.dataset.way);
      const misses = state.misses.includes(i) ? state.misses.filter((x) => x !== i) : [...state.misses, i];
      show({ ...state, misses }, `[data-way="${i}"]`);
    } else if ("show" in b.dataset) {
      // Nothing marked is a guess only if it is right: most who mark nothing just want to look.
      const right = named(state.sensor) === 8;
      show({ ...state, shown: true, guessed: state.misses.length > 0 || right }, `[data-sensor="${state.sensor}"]`);
    }
  });
  return {
    apply: (text) => {
      const next = parse(text);
      if (next) show(next);
    },
    target: () => root.querySelector(".lit"),
  };
});

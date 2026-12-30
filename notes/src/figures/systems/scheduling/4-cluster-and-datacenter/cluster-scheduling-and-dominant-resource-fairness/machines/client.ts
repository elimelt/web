// Browser side: pick a task, then a machine. A press on a machine moves the picked task if it fits there.
// A <Try> state is "solved" (the first task moved) or one of the ways to place all seven anew.

import { define, enable, part } from "#lib/figure.ts";
import { fits, free, place, TASKS, type Pick, type Places } from "./model.ts";
import { nextWaiting, OPENING, readout, svgFor } from "./render.ts";

define("drf-machines", (root) => {
  const svg = part(root, "svg");
  const again = part<HTMLButtonElement>(root, "again");
  let places: Places = [...OPENING];
  let picked = nextWaiting(places);

  const draw = (focus = "") => {
    svg.innerHTML = svgFor(places, picked);
    part(root, "readout").innerHTML = readout(places);
    if (focus) svg.querySelector<SVGGElement>(focus)?.focus();
  };
  const press = (el: Element) => {
    const g = el.closest<SVGGElement>("[data-task], [data-machine]");
    if (!g) return;
    const task = g.dataset.task === undefined ? -1 : Number(g.dataset.task);
    const machine = task < 0 ? Number(g.dataset.machine) : places[task];
    if (picked >= 0 && machine >= 0 && machine !== places[picked] && fits(TASKS[picked].size, free(places, machine))) {
      const moved = picked;
      places = places.with(picked, machine);
      picked = nextWaiting(places);
      draw(`[data-task="${moved}"]`);
    } else if (task >= 0) {
      picked = task;
      draw(`[data-task="${task}"]`);
    }
  };
  svg.addEventListener("click", (e) => press(e.target as Element));
  svg.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    press(e.target as Element);
  });
  const back = () => {
    places = [...OPENING];
    picked = nextWaiting(places);
    draw();
  };
  again.addEventListener("click", back);
  enable(root);
  return {
    apply: (state) => {
      places = state === "solved" ? [1, 0, 1, 1, 2, 2, 0] : place(state as Pick);
      picked = nextWaiting(places);
      draw();
    },
  };
});

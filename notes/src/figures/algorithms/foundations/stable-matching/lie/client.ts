// Selects the list S1 hands in and shows the run it leads to.

import { define, part } from "#lib/figure.ts";
import { FALSE, askItems, options, sides, status } from "./render.ts";

define("match-lie", (root) => {
  let list = FALSE;
  const draw = () => {
    part(root, "sides").innerHTML = sides(list);
    part(root, "options").innerHTML = options(list);
    part(root, "status").innerHTML = status(list);
    part(root, "asks").innerHTML = askItems(list);
  };
  const pick = (id: string) => {
    list = [...id].map(Number);
    draw();
  };
  root.addEventListener("click", (event) => {
    const id = (event.target as Element).closest<HTMLElement>("button")?.dataset.list;
    if (!id) return;
    pick(id);
    root.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  });
  draw();
  return { apply: (state) => pick([...state].map((d) => Number(d) - 1).join("")) };
});

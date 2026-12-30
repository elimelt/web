// Pick the list S1 hands in; the companies then ask, and the result shows.

import { define, part } from "#lib/figure.ts";
import { TRUE, askItems, options, sides, status } from "./render.ts";

define("match-lie", (root) => {
  let list = TRUE;
  const tried = [TRUE.join("")];
  const draw = () => {
    part(root, "sides").innerHTML = sides(list);
    part(root, "options").innerHTML = options(list, tried);
    part(root, "status").innerHTML = status(list);
    part(root, "asks").innerHTML = askItems(list);
  };
  const pick = (id: string) => {
    list = [...id].map(Number);
    if (!tried.includes(id)) tried.push(id);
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

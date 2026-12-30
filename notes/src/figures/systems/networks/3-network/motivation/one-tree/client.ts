// Browser side: another root, another tree.

import { define, part } from "#lib/figure.ts";
import { NAMES } from "./model.ts";
import { map, say } from "./render.ts";

define("wide-one-tree", (root) => {
  const pick = part<HTMLSelectElement>(root, "root");
  const show = (v: number) => {
    pick.value = String(v);
    part(root, "map").innerHTML = map(v);
    part(root, "say").innerHTML = say(v);
  };
  pick.disabled = false;
  show(Number(pick.value));
  pick.addEventListener("change", () => show(Number(pick.value)));
  root.addEventListener("click", (e) => {
    const city = (e.target as Element).closest<SVGElement>("[data-city]");
    if (city) show(Number(city.dataset.city));
  });
  return {
    /** The name of a city. */
    apply: (name) => show(Math.max(0, NAMES.indexOf(name))),
    target: () => part(root, "map"),
  };
});

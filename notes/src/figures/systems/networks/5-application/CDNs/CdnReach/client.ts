// Browser side: choose the three cities and how the viewer connects.

import { define, enable, part } from "#lib/figure.ts";
import { PLACES, STEPS, type Choice, type Connection } from "./model.ts";
import { START, mapHtml, rowsHtml } from "./render.ts";

define("cdn-reach", (root) => {
  let choice: Choice = { ...START };
  const map = part(root, "map");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const selects = [...root.querySelectorAll<HTMLSelectElement>("select")];

  const set = (next: Partial<Choice>) => {
    choice = { ...choice, ...next };
    map.innerHTML = mapHtml(choice);
    part(root, "rows").innerHTML = rowsHtml(choice);
    for (const s of selects) s.value = choice[s.name as "viewer" | "origin" | "edge"];
    for (const r of radios) r.checked = r.value === choice.connection;
  };

  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement | HTMLSelectElement;
    set(input instanceof HTMLSelectElement ? { [input.name]: input.value } : { connection: input.value as Connection });
  });
  map.addEventListener("click", (event) => {
    const city = (event.target as Element).closest<SVGGElement>("[data-city]")?.dataset.city;
    if (city) set({ edge: city });
  });
  enable(root);
  for (const s of selects) s.disabled = false;
  set({});

  return {
    target: () => part(root, "rows"),
    /** "Sydney, London, Singapore, new": viewer, origin, edge, connection. */
    apply(state) {
      const [viewer, origin, edge, connection] = state.split(", ");
      if (![viewer, origin, edge].every((n) => PLACES.some((p) => p.name === n)) || !(connection in STEPS)) throw new Error(`no state ${state}`);
      set({ viewer, origin, edge, connection: connection as Connection });
    },
  };
});

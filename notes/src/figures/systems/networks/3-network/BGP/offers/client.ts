// Browser side: tick who hears the route, change who it came from.

import { define, enable, part } from "#lib/figure.ts";
import { outcome, type Neighbour, type Source } from "./model.ts";
import { START, mapHtml, rowsHtml, totalHtml } from "./render.ts";

define("bgp-offers", (root) => {
  let source = START.source;
  let told = new Set<Neighbour>(START.told);
  const rows = part(root, "rows");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

  const draw = (focus?: string) => {
    const o = outcome(source, told);
    part(root, "map").innerHTML = mapHtml(o);
    rows.innerHTML = rowsHtml(o, true);
    part(root, "total").innerHTML = totalHtml(o);
    for (const r of radios) r.checked = r.value === source;
    if (focus) rows.querySelector<HTMLInputElement>(`input[value="${focus}"]`)?.focus();
  };

  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.type === "radio") {
      source = input.value as Source;
      told.delete(source);
      draw();
    } else {
      const n = input.value as Neighbour;
      if (input.checked) told.add(n);
      else told.delete(n);
      draw(n);
    }
  });
  enable(root);
  draw();
  return {
    /** "A BC": the route came from A, and B and C are told. */
    apply(state) {
      const [from, to = ""] = state.split(" ");
      source = from as Source;
      told = new Set(to.split("") as Neighbour[]);
      draw();
    },
  };
});

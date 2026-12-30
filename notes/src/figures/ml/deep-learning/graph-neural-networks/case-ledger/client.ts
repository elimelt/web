// Browser side: the button on a row takes that paper out of the collection, and
// both layers are computed again without it.

import { define, part } from "#lib/figure.ts";
import { indexOf, links, papers } from "./model.ts";
import { body, drawing, foot, verdict } from "./render.ts";

define("gcn-ledger", (root) => {
  const paper = indexOf(Number(root.dataset.paper));
  let out = new Set<number>();
  const draw = () => {
    part(root, "drawing").innerHTML = drawing(paper, out);
    part(root, "body").innerHTML = body(paper, out, true);
    part(root, "foot").innerHTML = foot(paper, out);
    part(root, "verdict").innerHTML = verdict(paper, out);
  };
  root.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button[data-id]");
    if (!button) return;
    const j = indexOf(Number(button.dataset.id));
    if (!out.delete(j)) out.add(j);
    draw();
    root.querySelector<HTMLButtonElement>(`button[data-id="${papers[j].id}"]`)?.focus();
  });
  draw();
  return {
    /** The papers to take out, as "183,997", or "all" for every neighbour. */
    apply(state) {
      out = new Set(state === "all" ? links[paper] : state.split(",").filter(Boolean).map((id) => indexOf(Number(id))));
      draw();
    },
  };
});

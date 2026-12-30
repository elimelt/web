// Browser side: the results are covered until the reader has marked a guess.

import { define, enable, part } from "#lib/figure.ts";
import type { Runs } from "./model.ts";
import { ask, cells, verdict } from "./render.ts";

define("recall-grid", (root) => {
  const runs = JSON.parse(root.dataset.runs!) as Runs;
  const grid = part(root, "grid");
  const show = part<HTMLButtonElement>(root, "show");
  const note = part(root, "note");
  const above = part(root, "ask");
  const marked = new Set<string>();
  let shown = false;

  const draw = () => {
    const at = document.activeElement?.closest<HTMLButtonElement>("button.rg-cell");
    const keep = at && grid.contains(at) ? at.value : null;
    grid.innerHTML = cells(runs, marked, shown, true);
    if (keep) grid.querySelector<HTMLButtonElement>(`button[value="${keep}"]`)?.focus();
    show.textContent = shown ? "Hide it again" : "Show what happened";
    above.textContent = ask(shown);
    note.textContent = shown ? verdict(runs, marked) : "";
  };
  grid.addEventListener("click", (event) => {
    const cell = (event.target as Element).closest<HTMLButtonElement>("button.rg-cell");
    if (!cell || shown) return;
    if (!marked.delete(cell.value)) marked.add(cell.value);
    draw();
  });
  show.addEventListener("click", () => {
    shown = !shown;
    if (!shown) marked.clear();
    draw();
  });
  show.hidden = false;
  enable(root);
  draw();
  return {
    apply(state) {
      shown = state === "show";
      draw();
    },
  };
});

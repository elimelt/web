// Browser side: a click runs an experiment or takes its result back.

import { define, part } from "#lib/figure.ts";
import { parse, start } from "./model.ts";
import { sheetHtml, statusHtml } from "./render.ts";

define("evidence-sheet", (root) => {
  let sheet = start();
  const draw = (focus?: string) => {
    part(root, "sheet").innerHTML = sheetHtml(sheet);
    part(root, "status").innerHTML = statusHtml(sheet);
    if (focus) root.querySelector<HTMLElement>(`[data-run="${focus}"]`)?.focus();
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (b?.dataset.add) {
      sheet.missing.delete(b.dataset.add);
      draw("again");
    } else if (b?.dataset.run) {
      const id = b.dataset.run;
      if (!sheet.run.delete(id)) sheet.run.add(id);
      // The first choice is made without help; after it, every row says what it is worth.
      sheet.count = true;
      draw(id);
    }
  });
  draw();
  return {
    apply(state) {
      sheet = parse(state);
      draw();
    },
    target: () => root.querySelector(".es-table"),
  };
});

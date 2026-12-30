// Browser side: strike out commands, print another field, and press a key to
// follow it from one stage to the next.

import { define, enable, part } from "#lib/figure.ts";
import { keyOf, run } from "./model.ts";
import { LOG } from "../flights.ts";
import { columnsHtml, keysHtml, sayHtml, START } from "./render.ts";

define("batch-pipes", (root) => {
  const cols = part(root, "cols");
  const field = part<HTMLSelectElement>(root, "field");
  const marked = part<HTMLSelectElement>(root, "lit");
  let s = { ...START };
  let lit = "ATL";

  const draw = () => {
    cols.innerHTML = columnsHtml(s, lit);
    part(root, "say").innerHTML = sayHtml(s);
    field.value = String(s.field);
    marked.innerHTML = keysHtml(s, lit);
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-stage]")) b.setAttribute("aria-pressed", String(!s.out.includes(Number(b.dataset.stage))));
  };

  enable(root);
  field.disabled = marked.disabled = false;
  marked.addEventListener("change", () => {
    lit = marked.value;
    draw();
  });
  field.addEventListener("change", () => {
    s = { ...s, field: Number(field.value) };
    lit = keyOf(run(LOG, { field: s.field, out: [] })[4][0]);
    draw();
  });
  root.addEventListener("click", (event) => {
    const t = event.target as Element;
    const b = t.closest<HTMLElement>("[data-stage]");
    if (b) {
      const i = Number(b.dataset.stage);
      s = { ...s, out: s.out.includes(i) ? s.out.filter((x) => x !== i) : [...s.out, i] };
      return draw();
    }
    const key = t.closest<HTMLElement>("[data-key]")?.dataset.key;
    if (key) {
      lit = key;
      draw();
    }
  });
  draw();
  return {
    /** "nosort", "all", or a key to follow. */
    apply(state) {
      if (state === "nosort") s = { field: 7, out: [1] };
      else s = { ...START };
      lit = state.length === 3 && state !== "all" ? state : "ATL";
      draw();
    },
  };
});

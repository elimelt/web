// Browser side: the reader's own input for each problem, and phrases in the
// text that open one.

import { define, part } from "#lib/figure.ts";
import { PROBLEMS, parse, run } from "./model.ts";
import { answersHtml, gridSvg } from "./render.ts";

define("window-rulings", (root) => {
  let shown: HTMLElement | null = null;
  for (const p of PROBLEMS) {
    const li = root.querySelector<HTMLElement>(`[data-id="${p.id}"]`)!;
    const field = part<HTMLInputElement>(li, "items");
    field.closest("label")!.hidden = false;
    const draw = () => {
      const items = parse(p, field.value);
      const ok = Array.isArray(items);
      field.setAttribute("aria-invalid", String(!ok));
      li.classList.toggle("wr-stale", !ok);
      if (!ok) {
        part(li, "answers").textContent = items;
        return;
      }
      const r = run(p, items);
      part(li, "grid").innerHTML = gridSvg(p, r);
      part(li, "answers").innerHTML = answersHtml(p, r);
    };
    field.addEventListener("input", draw);
  }
  return {
    /** "average" opens that problem, with the true ruling if the reader gave none. */
    apply(id) {
      shown = root.querySelector<HTMLElement>(`[data-id="${id}"]`);
      if (!shown || shown.querySelector("input[type=radio]:checked")) return;
      const truth = shown.classList.contains("wr-works") ? "works" : "fails";
      const radio = shown.querySelector<HTMLInputElement>(`input[value="${truth}"]`);
      if (radio) radio.checked = true;
    },
    target: () => shown,
  };
});

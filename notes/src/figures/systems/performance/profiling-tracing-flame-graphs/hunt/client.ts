// Choosing a box, or searching, lights up the boxes of the functions meant.

import { define, enable, part } from "#lib/figure.ts";
import { DRAWN, FUNCTIONS, find, step, type Box } from "./model.ts";
import { panel, type Choice } from "./render.ts";

define("flame-hunt", (root) => {
  const chart = part(root, "chart");
  const q = part<HTMLInputElement>(root, "q");
  const boxes = [...chart.querySelectorAll<HTMLElement>(".fh-box")];

  const show = (c: Choice) => {
    const lit = !c ? new Set<number>() : "fn" in c ? new Set([c.fn]) : find(c.query);
    boxes.forEach((el, i) => {
      const on = lit.has(DRAWN[i].fn);
      el.classList.toggle("fh-on", on);
      el.setAttribute("aria-pressed", String(on));
    });
    chart.classList.toggle("fh-chosen", lit.size > 0);
    part(root, "panel").innerHTML = panel(c);
  };
  const pick = (b: Box, focus: boolean) => {
    q.value = "";
    boxes.forEach((el, i) => (el.tabIndex = DRAWN[i] === b ? 0 : -1));
    if (focus) boxes[DRAWN.indexOf(b)].focus();
    show({ fn: b.fn });
  };
  const at = (e: Event): Box | undefined => {
    const el = (e.target as Element).closest<HTMLElement>(".fh-box");
    return el ? DRAWN[boxes.indexOf(el)] : undefined;
  };

  chart.addEventListener("click", (e) => {
    const b = at(e);
    if (b) pick(b, false);
  });
  chart.addEventListener("keydown", (e) => {
    const b = at(e);
    if (!b) return;
    if (e.key === "Escape") show(null);
    else if (e.key === "Enter" || e.key === " ") pick(b, true);
    else if (e.key.startsWith("Arrow")) pick(step(b, e.key), true);
    else return;
    e.preventDefault();
  });
  q.addEventListener("input", () => show({ query: q.value }));
  enable(root);

  return {
    // A function's name, or "search:" and what to look for.
    apply: (state) => {
      if (state.startsWith("search:")) {
        q.value = state.slice(7);
        show({ query: q.value });
        return;
      }
      q.value = "";
      show({ fn: FUNCTIONS.findIndex((f) => f.name === state) });
    },
  };
});

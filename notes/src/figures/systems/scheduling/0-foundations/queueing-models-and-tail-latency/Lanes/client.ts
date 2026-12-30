// Browser side: choose a rule, and the same requests are served under it.

import { define, enable, part } from "#lib/figure.ts";
import type { Rule } from "./model.ts";
import { opening, plots, verdict, waitLabel } from "./render.ts";

define("worker-lanes", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-rule]")];
  const show = (rule: Rule): void => {
    const s = opening();
    const p = plots(s, rule);
    part(root, "lanes").innerHTML = p.lanes;
    part(root, "stems").innerHTML = p.stems;
    part(root, "verdict").innerHTML = verdict(s, rule);
    part(root, "wait-label").textContent = waitLabel(s, rule);
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.rule === rule));
  };
  enable(root);
  for (const b of buttons) b.addEventListener("click", () => show(b.dataset.rule as Rule));
  return { apply: (rule) => show(rule as Rule) };
});

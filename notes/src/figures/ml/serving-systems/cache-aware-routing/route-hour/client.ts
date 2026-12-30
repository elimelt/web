// Browser side: a radio button picks one of the recorded rules.

import { define, enable, part } from "#lib/figure.ts";
import { type Rule, meters, rows, summary } from "./render.ts";

define("route-hour", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const draw = (rule: Rule) => {
    part(root, "meters").innerHTML = meters(rule);
    part(root, "rows").innerHTML = rows(rule);
    part(root, "summary").textContent = summary(rule);
  };
  enable(root);
  root.addEventListener("change", (e) => draw((e.target as HTMLInputElement).value as Rule));
  const now = radios.find((r) => r.checked);
  if (now) draw(now.value as Rule);
  return {
    apply(rule) {
      for (const r of radios) r.checked = r.value === rule;
      draw(rule as Rule);
    },
  };
});

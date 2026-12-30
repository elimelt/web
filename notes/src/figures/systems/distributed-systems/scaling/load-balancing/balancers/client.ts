// Browser side: a slider sets how often the servers report.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { every, plot, verdict } from "./render.ts";

define("lb-balancers", (root) => {
  const report = part<HTMLInputElement>(root, "report");
  const draw = eachFrame(() => {
    const r = Number(report.value);
    part(root, "plot").innerHTML = plot(r);
    part(root, "verdict").innerHTML = verdict(r);
    part(root, "every").textContent = every(r);
    report.setAttribute("aria-valuetext", every(r));
  });
  enable(root);
  report.addEventListener("input", draw);
  return {};
});

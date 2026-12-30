import { define, enable, part } from "#lib/figure.ts";
import { ALL, rowsHtml, statusHtml } from "./render.ts";

define("locality-queue", (root) => {
  const cap = part<HTMLInputElement>(root, "cap");
  const fit = part<HTMLButtonElement>(root, "fit");
  const apply = (key: string) => {
    if (!ALL[key]) return;
    const rule = key === "fit";
    fit.setAttribute("aria-pressed", String(rule));
    if (!rule) cap.value = key;
    root.classList.toggle("lq-rule", rule);
    part(root, "cap-now").textContent = rule ? "" : key;
    part(root, "rows").innerHTML = rowsHtml(key);
    part(root, "status").innerHTML = statusHtml(key);
  };
  cap.addEventListener("input", () => apply(cap.value));
  fit.addEventListener("click", () => apply(fit.getAttribute("aria-pressed") === "true" ? cap.value : "fit"));
  enable(root);
  return { apply };
});

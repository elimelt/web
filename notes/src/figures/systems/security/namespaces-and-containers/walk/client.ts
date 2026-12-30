// Browser side: a button selects the caller, and every namespace shows the result of the check.
import { define, enable } from "#lib/figure.ts";
import type { Ns } from "./model.ts";
import { answer } from "./render.ts";

define("ns-walk", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-caller]")];
  const show = (key: string) => {
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.caller === key));
    for (const p of root.querySelectorAll<HTMLElement>("[data-ns]")) p.innerHTML = answer(key, p.dataset.ns as Ns);
  };
  for (const b of buttons) b.addEventListener("click", () => show(b.dataset.caller!));
  enable(root);
  return { apply: show };
});

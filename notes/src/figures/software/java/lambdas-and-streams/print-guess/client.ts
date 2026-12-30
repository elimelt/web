// Browser side: press lines in the order they would be printed, then run.
import { define, enable, part } from "#lib/figure.ts";
import { toggle } from "./model.ts";
import { boxes, chips, says } from "./render.ts";

define("java-print-guess", (root) => {
  let guess: string[] = [];
  let ran = false;
  const draw = () => {
    const line = (document.activeElement as HTMLElement | null)?.dataset?.line;
    part(root, "chips").innerHTML = chips(guess);
    part(root, "boxes").innerHTML = boxes(guess, ran);
    part(root, "says").textContent = says(guess, ran);
    enable(root);
    if (line) root.querySelector<HTMLElement>(`[data-line="${line}"]`)?.focus();
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.line) guess = toggle(guess, b.dataset.line);
    ran = "run" in b.dataset;
    draw();
  });
  enable(root);
  return {};
});

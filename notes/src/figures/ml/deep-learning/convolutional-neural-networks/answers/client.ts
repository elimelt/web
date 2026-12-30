import { define, enable, part } from "#lib/figure.ts";
import { panels } from "./render.ts";

define("cnn-answers", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[name="digit"]')];
  const show = (digit: number) => {
    part(root, "panels").innerHTML = panels(digit);
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.value === String(digit))));
  };
  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[name="digit"]');
    if (b) show(Number(b.value));
  });
  enable(root);
  return { apply: (digit) => show(Number(digit)) };
});

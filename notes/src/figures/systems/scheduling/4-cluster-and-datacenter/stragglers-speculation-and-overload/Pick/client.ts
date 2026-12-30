import { define, enable, part } from "#lib/figure.ts";
import { verdict } from "./render.ts";

define("copy-pick", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("button")];
  const show = (name: string) => {
    for (const b of buttons) {
      b.setAttribute("aria-pressed", String(b.value === name));
      if (b.value === name) b.classList.add("pk-open");
    }
    part(root, "verdict").innerHTML = verdict(name);
  };
  for (const b of buttons) b.addEventListener("click", () => show(b.value));
  enable(root);
  return { apply: show };
});

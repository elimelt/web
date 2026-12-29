import { define, enable, part } from "#lib/figure.ts";
import { pictureHtml, verdictHtml } from "./render.ts";

define("tile-bank-rows", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[name="width"]')];
  const set = (width: number) => {
    for (const b of buttons) b.setAttribute("aria-pressed", String(Number(b.value) === width));
    part(root, "width").textContent = String(width);
    part(root, "picture").innerHTML = pictureHtml(width);
    part(root, "pad").hidden = width === 32;
    part(root, "verdict").innerHTML = verdictHtml(width);
  };
  for (const b of buttons) b.addEventListener("click", () => set(Number(b.value)));
  enable(root);
  return { apply: (state) => set(Number(state)) };
});

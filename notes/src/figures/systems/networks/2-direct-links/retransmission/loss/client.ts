import { define, part } from "#lib/figure.ts";
import { plotHtml, plotLabel, type Loss } from "./render.ts";

define("arq-loss", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[name="loss"]')];
  const show = (loss: string) => {
    part(root, "plot").innerHTML = plotHtml(loss as Loss);
    root.querySelector("svg")!.setAttribute("aria-label", plotLabel(loss as Loss));
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === loss));
  };
  for (const b of buttons) {
    b.disabled = false;
    b.addEventListener("click", () => show(b.value));
  }
  return { apply: show };
});

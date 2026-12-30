// Browser side: a click on a name in the left book erases that one instead.

import { define, enable, part } from "#lib/figure.ts";
import { sheetsHtml, statusText } from "./render.ts";

define("hash-move-up", (root) => {
  const pair = part(root, "pair");
  const draw = (gone: string) => {
    pair.innerHTML = sheetsHtml(gone, true);
    part(root, "status").textContent = statusText(gone);
  };
  pair.addEventListener("click", (event) => {
    const name = (event.target as Element).closest<HTMLElement>("[data-name]")?.dataset.name;
    if (!name) return;
    draw(name);
    pair.querySelector<HTMLElement>(`[data-name="${name}"]`)?.focus({ preventScroll: true });
  });
  enable(root);
  return { apply: draw };
});

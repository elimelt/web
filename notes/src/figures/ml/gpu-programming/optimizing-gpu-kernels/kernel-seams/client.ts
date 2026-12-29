// Browser side: pressing a seam joins or splits the kernels on its two sides.

import { define, enable, part } from "#lib/figure.ts";
import { apart, usual, type Joined } from "./model.ts";
import { barsHtml, chainHtml } from "./render.ts";

define("kernel-seams", (root) => {
  let joined: Joined = usual();
  const draw = (focus?: string) => {
    part(root, "chain").innerHTML = chainHtml(joined, true);
    part(root, "bars").innerHTML = barsHtml(joined);
    if (focus) root.querySelector<HTMLElement>(`[data-seam="${focus}"]`)?.focus();
  };
  enable(root);
  draw();
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name) joined = b.name === "none" ? apart() : usual();
    else joined[Number(b.dataset.seam)] = !joined[Number(b.dataset.seam)];
    draw(b.dataset.seam);
  });
  return {
    /** "none", "usual", or the number of the one seam to join. */
    apply(state) {
      joined = state === "none" ? apart() : state === "usual" ? usual() : apart().map((_, i) => i === Number(state));
      draw();
    },
  };
});

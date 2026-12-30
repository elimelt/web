// Pressing an address marks every read of the same one; arrow keys move about the grid.

import { define, enable, part } from "#lib/figure.ts";
import { detailHtml, gridHtml, scoreHtml } from "./render.ts";

define("nested-reads", (root) => {
  const grid = part(root, "grid");
  let walk = 0;
  let chosen: number | null = null;
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const hint = part(root, "detail").innerHTML;

  const draw = (focus = false) => {
    grid.innerHTML = gridHtml(walk, chosen);
    part(root, "score").innerHTML = scoreHtml(walk);
    part(root, "detail").innerHTML = chosen === null ? hint : detailHtml(walk, chosen);
    radios.forEach((r, k) => (r.checked = k === walk));
    if (focus) grid.querySelector<HTMLElement>(`[data-i="${chosen}"]`)?.focus();
  };
  const choose = (i: number) => {
    chosen = i;
    draw(true);
  };

  grid.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-i]");
    if (b) choose(Number(b.dataset.i));
  });
  grid.addEventListener("keydown", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-i]");
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -5, ArrowRight: 5 }[event.key];
    if (!b || !step) return;
    event.preventDefault();
    const next = Number(b.dataset.i) + step;
    if (next >= 0 && next < 24) choose(next);
  });
  radios.forEach((r, k) =>
    r.addEventListener("change", () => {
      walk = k;
      draw();
    }),
  );
  enable(root);
  return {
    /** "walk 1", or "read 1" to mark one address of the first walk. */
    apply(state) {
      const [what, n] = state.split(" ");
      walk = what === "walk" ? Number(n) : 0;
      chosen = what === "read" ? Number(n) - 1 : null;
      draw();
    },
    target: () => grid,
  };
});

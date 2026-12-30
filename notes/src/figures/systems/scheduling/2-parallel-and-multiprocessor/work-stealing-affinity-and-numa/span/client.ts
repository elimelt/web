// Browser side: a cell of the table draws one run of its program.

import { define, enable, part } from "#lib/figure.ts";
import { CUTS, PIECES, type Rule } from "./model.ts";
import { sayHtml, treeSvg } from "./render.ts";

define("steal-span", (root) => {
  const table = part(root, "table");
  const cell = (key: string) => table.querySelector<HTMLElement>(`[data-at="${key}"]`);

  const show = (key: string, rule: Rule = "oldest") => {
    const [i, j] = key.split(" ").map(Number);
    part(root, "tree").innerHTML = treeSvg(PIECES[j], CUTS[i], rule);
    part(root, "say").innerHTML = sayHtml(PIECES[j], CUTS[i], rule);
    // The table counts runs that steal the oldest, so no cell stands for a run with the newest.
    for (const b of table.querySelectorAll<HTMLElement>("[data-at]")) b.setAttribute("aria-pressed", `${rule === "oldest" && b.dataset.at === key}`);
  };

  enable(root);
  table.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-at]");
    if (b) show(b.dataset.at!);
  });
  table.addEventListener("keydown", (event) => {
    const at = (event.target as Element).closest<HTMLElement>("[data-at]")?.dataset.at;
    const by = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    if (!at || !by) return;
    event.preventDefault();
    const [i, j] = at.split(" ").map(Number);
    cell(`${i + by[0]} ${j + by[1]}`)?.focus();
  });
  return {
    /** "row col", with "newest" after it for thieves at the other end. */
    apply(state) {
      const [i, j, rule] = state.split(" ");
      show(`${i} ${j}`, rule === "newest" ? "newest" : "oldest");
    },
  };
});

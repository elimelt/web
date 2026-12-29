// Browser side: a cell of the table runs its program and keeps the count.

import { define, part } from "#lib/figure.ts";
import { CUTS, PIECES, type Rule } from "./model.ts";
import { sayHtml, tableHtml, treeSvg } from "./render.ts";

define("steal-span", (root) => {
  const table = part(root, "table");
  const seen = new Set(["0 0"]);

  const show = (key: string, rule: Rule = "oldest") => {
    const [i, j] = key.split(" ").map(Number);
    if (rule === "oldest") seen.add(key);
    part(root, "tree").innerHTML = treeSvg(PIECES[j], CUTS[i], rule);
    part(root, "say").innerHTML = sayHtml(PIECES[j], CUTS[i], rule);
    const focus = table.contains(document.activeElement);
    table.innerHTML = tableHtml(seen, rule === "oldest" ? key : null, true);
    if (focus) table.querySelector<HTMLElement>(`[data-at="${key}"]`)?.focus();
  };

  table.innerHTML = tableHtml(seen, "0 0", true);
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
    table.querySelector<HTMLElement>(`[data-at="${i + by[0]} ${j + by[1]}"]`)?.focus();
  });
  return {
    /** "row col", with "newest" after it for thieves at the other end. */
    apply(state) {
      const [i, j, rule] = state.split(" ");
      show(`${i} ${j}`, rule === "newest" ? "newest" : "oldest");
    },
  };
});

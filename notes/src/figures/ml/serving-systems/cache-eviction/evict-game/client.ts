// Browser side: a tap on a row drops that conversation, and the requests go on
// until the next one that doesn't fit.

import { define, enable, part } from "#lib/figure.ts";
import { board, by, ideal, longestSilent } from "./model.ts";
import { rowsHtml, statusHtml } from "./render.ts";

define("evict-game", (root) => {
  const rows = part(root, "rows");
  const again = part<HTMLButtonElement>(root, "again");
  let drops: string[] = [];

  const draw = () => {
    const b = board(drops);
    part(root, "status").innerHTML = statusHtml(b);
    rows.innerHTML = rowsHtml(b);
    again.hidden = drops.length === 0;
    return b;
  };
  enable(root);
  draw();
  rows.addEventListener("click", (event) => {
    const who = (event.target as Element).closest<HTMLElement>("[data-drop]")?.dataset.drop;
    if (!who) return;
    const byKey = event.detail === 0; // Enter or Space on the button
    drops.push(who);
    const b = draw();
    if (byKey) (b.over ? again : rows.querySelector<HTMLButtonElement>("button"))?.focus();
  });
  again.addEventListener("click", () => {
    drops = [];
    draw();
    rows.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  });
  return {
    /** "best" or "silent": a finished game, played by that rule. */
    apply(state) {
      drops = state === "best" ? ideal() : by(longestSilent);
      draw();
    },
  };
});

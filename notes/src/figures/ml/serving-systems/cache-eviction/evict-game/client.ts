// Browser side: starts on the finished LRU replay. After "Choose the evictions", a tap
// on a row evicts that conversation, and the requests go on until the next one that doesn't fit.

import { define, enable, part } from "#lib/figure.ts";
import { board, by, ideal, longestSilent } from "./model.ts";
import { type By, namesHead, rowsHtml, statusHtml } from "./render.ts";

define("evict-game", (root) => {
  const rows = part(root, "rows");
  const again = part<HTMLButtonElement>(root, "again");
  let drops = by(longestSilent);
  let who: By = "silent";

  const draw = () => {
    const b = board(drops);
    part(root, "status").innerHTML = statusHtml(b, who);
    part(root, "names").textContent = namesHead(b);
    rows.innerHTML = rowsHtml(b);
    again.hidden = drops.length === 0;
    again.textContent = b.over ? "Choose the evictions" : "Start over";
    return b;
  };
  enable(root);
  draw();
  rows.addEventListener("click", (event) => {
    const out = (event.target as Element).closest<HTMLElement>("[data-drop]")?.dataset.drop;
    if (!out) return;
    const byKey = event.detail === 0; // Enter or Space on the button
    drops.push(out);
    const b = draw();
    if (byKey) (b.over ? again : rows.querySelector<HTMLButtonElement>("button"))?.focus();
  });
  again.addEventListener("click", () => {
    drops = [];
    who = "own";
    draw();
    rows.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  });
  return {
    /** "best" or "silent": a finished game, played by that rule. */
    apply(state) {
      who = state === "best" ? "best" : "silent";
      drops = state === "best" ? ideal() : by(longestSilent);
      draw();
    },
  };
});

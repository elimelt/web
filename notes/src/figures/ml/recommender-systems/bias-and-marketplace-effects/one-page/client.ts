// Browser side: click results, or let the rankers draft the page again.

import { define, enable, part } from "#lib/figure.ts";
import { firstClicks, listHtml, pageFor, voteHtml } from "./render.ts";

define("one-page", (root) => {
  const list = part(root, "list");
  const clicked = firstClicks();
  let toss = 1;
  const draw = (focus?: string) => {
    const page = pageFor(toss);
    list.innerHTML = listHtml(page, clicked);
    part(root, "vote").innerHTML = voteHtml(page, clicked);
    enable(root);
    if (focus) list.querySelector<HTMLElement>(`[value="${focus}"]`)?.focus({ preventScroll: true });
  };
  draw();
  list.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    const item = Number(b.value);
    if (!clicked.delete(item)) clicked.add(item);
    draw(b.value);
  });
  part(root, "toss").addEventListener("click", () => {
    toss++;
    draw();
  });
  return {};
});

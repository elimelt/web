// Pick a session to see which versions its query returns, and why.

import { define, part } from "#lib/figure.ts";
import { names } from "./model.ts";
import { idsHtml, outHtml, pageHtml, queryText, whoHtml } from "./render.ts";

define("see-page", (root) => {
  let who = "B";

  const draw = (focus = false) => {
    part(root, "who").innerHTML = whoHtml(who);
    part(root, "page").innerHTML = pageHtml(who);
    part(root, "ids").innerHTML = idsHtml(who);
    part(root, "query").textContent = queryText(who);
    part(root, "out").textContent = outHtml(who);
    if (focus) root.querySelector<HTMLElement>(`[data-who="${who}"]`)?.focus({ preventScroll: true });
  };

  root.addEventListener("click", (event) => {
    const picked = (event.target as Element).closest<HTMLElement>("[data-who]")?.dataset.who;
    if (!picked) return;
    who = picked;
    draw(true);
  });
  root.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step || !(event.target as HTMLElement).dataset.who) return;
    event.preventDefault();
    who = names[(names.indexOf(who) + step + names.length) % names.length];
    draw(true);
  });
  return {
    apply: (state) => {
      who = state;
      draw();
    },
  };
});

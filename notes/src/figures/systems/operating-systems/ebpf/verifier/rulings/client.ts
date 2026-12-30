// Browser side: picks which program of the table is shown with its states.

import { define, enable, part } from "#lib/figure.ts";
import { keys } from "./model.ts";
import { FIRST, linesHtml, verdictHtml } from "./render.ts";

define("verifier-rulings", (root) => {
  const lines = part(root, "lines");
  const verdict = part(root, "verdict");
  const sheet = part(root, "sheet");

  const choose = (id: string) => {
    for (const b of sheet.querySelectorAll<HTMLElement>("[data-id]")) b.setAttribute("aria-pressed", String(b.dataset.id === id));
    lines.innerHTML = linesHtml(id);
    verdict.innerHTML = verdictHtml(id);
  };

  enable(root);
  sheet.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-id]");
    if (!b) return;
    choose(b.dataset.id!);
    // On a phone the program sits above the table and may be off screen.
    if (lines.getBoundingClientRect().top < 0) lines.scrollIntoView({ block: "start", behavior: "auto" });
  });
  return {
    /** "1:mod16" shows that program. */
    apply(state) {
      if (keys.includes(state)) choose(state);
    },
    target: () => root.querySelector(".vr-program"),
  };
});

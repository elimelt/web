// Browser side: hides the long runs until the reader has picked a winner.

import { define, part } from "#lib/figure.ts";
import { alt, chart, verdict } from "./render.ts";

define("passes-race", (root) => {
  const area = part(root, "chart");
  const show = (open: boolean, pick: string | null = null) => {
    area.innerHTML = chart(open);
    area.setAttribute("aria-label", alt(open));
    part(root, "ask").hidden = open;
    part(root, "verdict").textContent = open ? verdict(pick) : "";
  };
  show(false);
  part(root, "ask").addEventListener("click", (ev) => {
    const pick = (ev.target as Element).closest<HTMLElement>("[data-pick]")?.dataset.pick;
    if (pick) show(true, pick);
  });
  return { apply: () => show(true) };
});

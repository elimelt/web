// Browser side: a button, or words in the text, moves the line to another tier.

import { define, enable, part } from "#lib/figure.ts";
import { TIERS, loadWins, place } from "./model.ts";
import { say } from "./render.ts";

define("tier-ruler", (root) => {
  const plot = root.querySelector<HTMLElement>(".tr-plot")!;
  const dots = [...root.querySelectorAll<HTMLElement>(".tr-dot")];
  const chips = [...root.querySelectorAll<HTMLButtonElement>(".tr-tiers button")];
  const apply = (id: string) => {
    const tier = TIERS.find((t) => t.id === id)!;
    plot.style.setProperty("--at", `${place(tier.rate) * 100}%`);
    part<HTMLOutputElement>(root, "say").value = say(tier);
    for (const d of dots) d.dataset.wins = loadWins(tier.rate, Number(d.dataset.gpu)) ? "load" : "compute";
    for (const c of chips) c.setAttribute("aria-pressed", String(c.dataset.tier === id));
  };
  enable(root);
  for (const c of chips) c.addEventListener("click", () => apply(c.dataset.tier!));
  return { apply };
});

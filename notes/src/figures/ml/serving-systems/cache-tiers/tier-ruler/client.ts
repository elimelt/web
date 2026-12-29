// Browser side: the line follows the slider or a named tier.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { TIERS, loadWins, place, rateAt, show, tierAt } from "./model.ts";
import { START, STEPS, say } from "./render.ts";

define("tier-ruler", (root) => {
  const slider = part<HTMLInputElement>(root, "tier");
  const plot = root.querySelector<HTMLElement>(".tr-plot")!;
  const dots = [...root.querySelectorAll<HTMLElement>(".tr-dot")];
  const chips = [...root.querySelectorAll<HTMLButtonElement>(".tr-tiers button")];
  let rate = START;
  const draw = eachFrame(() => {
    plot.style.setProperty("--at", `${place(rate) * 100}%`);
    slider.setAttribute("aria-valuetext", `${show(rate)} GB/s`);
    part<HTMLOutputElement>(root, "say").value = say(rate);
    for (const d of dots) d.dataset.wins = loadWins(rate, Number(d.dataset.gpu)) ? "load" : "compute";
    for (const c of chips) c.setAttribute("aria-pressed", String(Number(c.dataset.rate) === tierAt(rate)?.rate));
  });
  const set = (r: number) => {
    rate = r;
    slider.value = String(Math.round(place(r) * STEPS));
    draw();
  };
  enable(root);
  set(START);
  slider.addEventListener("input", () => {
    rate = rateAt(Number(slider.value) / STEPS);
    draw();
  });
  for (const c of chips) c.addEventListener("click", () => set(Number(c.dataset.rate)));
  return { apply: (id) => set(TIERS.find((t) => t.id === id)!.rate) };
});

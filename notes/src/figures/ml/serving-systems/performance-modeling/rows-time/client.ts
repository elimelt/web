// Browser side: hides the recorded runs until the reader has guessed.

import { define, enable, part } from "#lib/figure.ts";
import { whole } from "../plot.ts";
import { ANSWER, ASKING, guessAt, toMs, verdict } from "./render.ts";

define("rows-time", (root) => {
  const slider = part<HTMLInputElement>(root, "slider");
  const show = part<HTMLButtonElement>(root, "show");
  const said = part(root, "said");
  let shown = false;
  const draw = () => {
    const ms = toMs(Number(slider.value));
    part<HTMLOutputElement>(root, "guess").value = `${whole(ms)} ms`;
    slider.setAttribute("aria-valuetext", `${whole(ms)} ms`);
    for (const g of root.querySelectorAll<SVGElement>(".guess")) g.setAttribute("transform", guessAt(g.dataset.layout!, ms));
    said.textContent = shown ? verdict(ms) : "The matrix is 16,384 numbers square, 4 bytes each.";
  };
  const turn = (to: boolean) => {
    shown = to;
    root.dataset.state = shown ? "shown" : "asking";
    delete root.dataset.only;
    show.textContent = shown ? "Hide it again" : "Show what it took";
    for (const s of root.querySelectorAll("svg")) s.setAttribute("aria-label", shown ? ANSWER : ASKING);
    draw();
  };
  enable(root);
  turn(false);
  slider.addEventListener("input", draw);
  show.addEventListener("click", () => turn(!shown));
  return {
    apply(series) {
      turn(true);
      root.dataset.only = series;
    },
    target: () => [...root.querySelectorAll("svg")].find((s) => s.getClientRects().length) ?? null,
  };
});

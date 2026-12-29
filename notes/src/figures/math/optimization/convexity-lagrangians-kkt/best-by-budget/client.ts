// Browser side: the slider, or a phrase in the text, sets the price and with it
// the slope of the line.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { PRICES, parse, type Kind } from "./model.ts";
import { moving, reading } from "./render.ts";

define("best-by-budget", (root) => {
  const of = root.dataset.of as Kind;
  const slider = part<HTMLInputElement>(root, "tilt");
  let price = PRICES[of].start;
  const draw = eachFrame(() => {
    part(root, "moving").innerHTML = moving(of, price);
    part(root, "price").textContent = price.toFixed(2);
    part(root, "reading").textContent = reading(of, price);
  });
  slider.addEventListener("input", () => {
    price = parse(of, slider.value);
    draw();
  });
  enable(root);
  return {
    apply: (text) => {
      price = parse(of, text);
      slider.value = price.toFixed(2);
      draw();
    },
  };
});

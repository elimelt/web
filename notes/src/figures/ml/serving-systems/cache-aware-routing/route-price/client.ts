// Browser side: the slider picks one of the recorded prices.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { PRICES, moving, price, state } from "./render.ts";

define("route-price", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  const draw = eachFrame(() => {
    const k = Number(slider.value);
    part<HTMLOutputElement>(root, "price").value = price(k);
    slider.setAttribute("aria-valuetext", price(k));
    part(root, "state").innerHTML = state(k);
    root.querySelector('[data-part="moving"]')!.innerHTML = moving(k);
  });
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  return {
    apply(wanted) {
      slider.value = String(PRICES.findIndex((p) => String(p.price) === wanted));
      draw();
    },
  };
});

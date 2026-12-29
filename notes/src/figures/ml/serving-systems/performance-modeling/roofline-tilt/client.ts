// Browser side: the slider moves the H100's point along its limits.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { whole } from "../plot.ts";
import { named, place, say, toTokens } from "./render.ts";

define("roofline-tilt", (root) => {
  const slider = part<HTMLInputElement>(root, "slider");
  const draw = () => {
    const tokens = toTokens(Number(slider.value));
    const words = `${whole(tokens)} token${tokens === 1 ? "" : "s"}`;
    part<HTMLOutputElement>(root, "tokens").value = words;
    slider.setAttribute("aria-valuetext", words);
    part(root, "said").innerHTML = say(tokens);
    for (const g of root.querySelectorAll<SVGElement>(".at")) {
      g.setAttribute("transform", place(g.dataset.layout!, tokens));
      g.querySelector(".name")!.innerHTML = named(g.dataset.layout!, tokens);
    }
  };
  enable(root);
  slider.addEventListener("input", eachFrame(draw));
  return {
    apply(tokens) {
      slider.value = String(Math.round(10 * Math.log2(Number(tokens))));
      draw();
    },
  };
});

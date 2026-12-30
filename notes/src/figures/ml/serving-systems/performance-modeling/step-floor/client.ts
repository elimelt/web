// Browser side: batch size and the link between the GPUs.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import type { Link } from "../model.ts";
import { whole } from "../plot.ts";
import { lines, say } from "./render.ts";

define("step-floor", (root) => {
  const slider = part<HTMLInputElement>(root, "slider");
  const links = [...root.querySelectorAll<HTMLInputElement>('[name="link"]')];
  const draw = () => {
    const tokens = Number(slider.value);
    const link = links.find((r) => r.checked)!.value as Link;
    part<HTMLOutputElement>(root, "tokens").value = whole(tokens);
    part(root, "said").innerHTML = say(tokens, link);
    for (const g of root.querySelectorAll<SVGElement>(".lines")) g.innerHTML = lines(g.dataset.layout!, tokens, link);
  };
  const soon = eachFrame(draw);
  enable(root);
  draw();
  slider.addEventListener("input", soon);
  for (const r of links) r.addEventListener("change", soon);
  return {
    // "2048" or "2048 card"
    apply(state) {
      const [tokens, link = "nvlink"] = state.split(" ");
      slider.value = tokens;
      for (const r of links) r.checked = r.value === link;
      draw();
    },
  };
});

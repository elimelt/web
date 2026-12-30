// Browser side: the slider moves the point where the next prompts part.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { scene } from "./model.ts";
import { rows, share, shared, spoken, verdict } from "./render.ts";

define("hybrid-cut", (root) => {
  const cut = part<HTMLInputElement>(root, "cut");
  const draw = eachFrame(() => {
    const s = scene(Number(cut.value));
    const box = part(root, "rows");
    box.innerHTML = rows(s);
    box.style.setProperty("--cut", String(share(s.at)));
    part(root, "shared").textContent = shared(s.at);
    part(root, "verdict").textContent = verdict(s);
    cut.setAttribute("aria-valuetext", spoken(s.at));
  });
  enable(root);
  cut.addEventListener("input", draw);
  draw();
  return {
    apply(at) {
      cut.value = at;
      draw();
    },
  };
});

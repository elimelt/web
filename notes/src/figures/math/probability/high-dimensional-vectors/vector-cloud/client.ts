// Browser side: the slider chooses the number of dimensions of the right-hand cloud.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { count } from "#lib/format.ts";
import { SIZES, cloud } from "./model.ts";
import { START, at, wedge, words } from "./render.ts";

define("pb-vector-cloud", (root) => {
  const slider = part<HTMLInputElement>(root, "d");
  const live = part(root, "live");
  const dots = [...live.querySelectorAll("circle")];

  const draw = () => {
    const d = SIZES[Number(slider.value)];
    const c = cloud(d);
    const w = words(c, d);
    c.dots.forEach((p, i) => {
      const [x, y] = at(p);
      dots[i].setAttribute("cx", x);
      dots[i].setAttribute("cy", y);
    });
    live.querySelector(".vc-wedge")!.setAttribute("d", wedge(c.off));
    part(live, "size").textContent = count(d);
    part(live, "angles").textContent = w.angles;
    part(live, "lengths").textContent = w.lengths;
    part(live, "shares").textContent = w.shares;
    slider.setAttribute("aria-valuetext", `${d} dimensions, 95% of angles ${w.angles}`);
  };

  enable(root);
  slider.value = `${START}`;
  slider.addEventListener("input", eachFrame(draw));
  return {
    /** A number of dimensions that the slider has. */
    apply(state) {
      slider.value = `${SIZES.indexOf(Number(state))}`;
      draw();
    },
    target: () => live,
  };
});

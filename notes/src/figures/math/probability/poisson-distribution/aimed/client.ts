// Browser side: the slider aims a share of the hits, the box colours them, the button draws a new map.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { START, others, view } from "./render.ts";

define("pb-poisson-aimed", (root) => {
  const percent = part<HTMLInputElement>(root, "percent");
  const colour = part<HTMLInputElement>(root, "colour");
  let seed = START.seed;
  /** The count over many maps, kept once made. */
  const known = new Map<string, string>();

  const draw = () => {
    const v = view(seed, Number(percent.value));
    part(root, "free").setAttribute("d", v.free);
    part(root, "aimed").setAttribute("d", v.aimed);
    part(root, "share").textContent = v.share;
    part(root, "pairs").textContent = v.pairs;
    part(root, "verdict").textContent = v.verdict;
    if (!known.has(percent.value)) known.set(percent.value, others(Number(percent.value)));
    part(root, "others").textContent = known.get(percent.value)!;
    part(root, "mark").style.left = `${v.at}%`;
    percent.setAttribute("aria-valuetext", v.share);
    root.classList.toggle("pa-shown", colour.checked);
  };

  enable(root);
  // A reload can bring back a setting that isn't the drawn one.
  percent.value = `${START.percent}`;
  colour.checked = false;
  percent.addEventListener("input", eachFrame(draw));
  colour.addEventListener("change", draw);
  part(root, "again").addEventListener("click", () => {
    seed++;
    draw();
  });
  return {
    /** A share in percent. */
    apply(state) {
      percent.value = state;
      draw();
    },
  };
});

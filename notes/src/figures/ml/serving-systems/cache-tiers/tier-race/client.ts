// Browser side: picks one of the recorded runs.

import { define, enable, part } from "#lib/figure.ts";
import { drawing, times } from "./render.ts";

define("tier-race", (root) => {
  const speeds = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const draw = () => {
    const ratio = Number(speeds.find((x) => x.checked)!.value);
    part(root, "drawing").innerHTML = drawing(ratio);
    part(root, "times").innerHTML = times(ratio);
  };
  enable(root);
  draw();
  root.addEventListener("change", draw);
  return {
    apply(ratio) {
      for (const x of speeds) x.checked = x.value === ratio;
      draw();
    },
  };
});

// Browser side of the step figure: one slider, arrow keys move it by one.

import { define, enable, part } from "#lib/figure.ts";
import { cells, says } from "./render.ts";

define("bloom-step-line", (root) => {
  const pick = part<HTMLInputElement>(root, "pick");
  const draw = () => {
    const step = Number(pick.value);
    part<HTMLOutputElement>(root, "step").value = `${step}`;
    part(root, "says").innerHTML = says(step);
    part(root, "cells").innerHTML = cells(step);
  };
  enable(root);
  draw();
  pick.addEventListener("input", draw);
  return {
    apply(state) {
      pick.value = state;
      draw();
    },
  };
});

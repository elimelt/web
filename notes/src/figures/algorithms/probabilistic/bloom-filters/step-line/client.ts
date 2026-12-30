// Browser side of the step figure: a slider, and a box to type an exact step in.

import { define, enable, part } from "#lib/figure.ts";
import { cells, says } from "./render.ts";

define("bloom-step-line", (root) => {
  const pick = part<HTMLInputElement>(root, "pick");
  const typed = part<HTMLInputElement>(root, "step");
  const draw = () => {
    const step = Number(pick.value);
    // While someone types, the box is theirs.
    if (document.activeElement !== typed) typed.value = `${step}`;
    part(root, "says").innerHTML = says(step);
    part(root, "cells").innerHTML = cells(step);
  };
  enable(root);
  draw();
  pick.addEventListener("input", draw);
  typed.addEventListener("input", () => {
    if (typed.value === "") return;
    pick.value = typed.value; // the slider keeps it between 0 and 511
    draw();
  });
  typed.addEventListener("change", () => {
    typed.value = pick.value;
  });
  return {
    apply(state) {
      pick.value = state;
      draw();
    },
  };
});

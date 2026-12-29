// The two sliders: how often to sample, and when in the cycle to start.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { dots, verdict, type State } from "./render.ts";

define("in-step", (root) => {
  const rate = part<HTMLInputElement>(root, "rate");
  const start = part<HTMLInputElement>(root, "start");
  const draw = eachFrame(() => {
    const s: State = { rate: Number(rate.value), start: Number(start.value) };
    part(root, "dots").innerHTML = dots(s);
    part(root, "verdict").innerHTML = verdict(s);
    part(root, "rate-out").textContent = `${s.rate} Hz`;
    part(root, "start-out").textContent = `${s.start} ms`;
  });
  rate.addEventListener("input", draw);
  start.addEventListener("input", draw);
  enable(root);
  return {
    // "rate" or "rate start"
    apply: (state) => {
      const [r, s] = state.split(" ");
      rate.value = r;
      if (s) start.value = s;
      draw();
    },
  };
});

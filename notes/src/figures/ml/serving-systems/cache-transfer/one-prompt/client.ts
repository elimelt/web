// Browser side: the slider sets the wire's speed.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { START, drawing, speedAt, speedText, spoken, stepOf, waits } from "./render.ts";

define("cache-transfer-one", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  let speed = START;
  const draw = eachFrame(() => {
    part<HTMLOutputElement>(root, "speed").value = speedText(speed);
    slider.setAttribute("aria-valuetext", spoken(speed));
    part(root, "stairs").innerHTML = drawing(speed);
    part(root, "waits").innerHTML = waits(speed);
  });
  const set = (to: number) => {
    speed = to;
    draw();
  };
  enable(root);
  // A browser may bring back an earlier position of the slider.
  if (Number(slider.value) !== stepOf(START)) set(speedAt(Number(slider.value)));
  slider.addEventListener("input", () => set(speedAt(Number(slider.value))));
  return {
    apply(state) {
      const to = Number(state) / 8; // the text speaks in Gb/s
      slider.value = String(stepOf(to));
      set(to);
    },
  };
});

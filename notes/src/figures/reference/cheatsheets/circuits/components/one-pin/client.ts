import { define, enable, part } from "#lib/figure.ts";
import { panels } from "./render.ts";

define("one-pin", (root) => {
  const slider = part<HTMLInputElement>(root, "pin");
  const draw = (): void => {
    const pin = Number(slider.value);
    part(root, "panels").innerHTML = panels(pin);
    part(root, "value").textContent = `${pin} V`;
    slider.setAttribute("aria-valuetext", `${pin} volts`);
  };
  slider.addEventListener("input", draw);
  enable(root);
  return {
    apply: (volts) => {
      slider.value = volts;
      draw();
    },
  };
});

import { define, enable, part } from "#lib/figure.ts";
import { FRAMES, START, drawing, footText } from "./render.ts";

define("ordering-cities", (root) => {
  const input = part<HTMLInputElement>(root, "behind");
  const draw = () => {
    const v = Number(input.value);
    for (const k of ["page", "phone"] as const) root.querySelector(`svg[data-frame="${k}"]`)!.innerHTML = drawing(FRAMES[k], v);
    part(root, "value").textContent = `${v} µs`;
    if (part(root, "foot").textContent !== footText(v)) part(root, "foot").textContent = footText(v);
  };
  enable(root);
  input.value = `${START}`;
  input.addEventListener("input", draw);
  return {
    apply(v) {
      input.value = v;
      draw();
    },
  };
});

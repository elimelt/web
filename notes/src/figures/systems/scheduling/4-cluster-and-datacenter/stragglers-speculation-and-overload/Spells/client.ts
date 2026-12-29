import { define, enable, part } from "#lib/figure.ts";
import { drawing } from "./render.ts";

define("copy-spells", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const draw = () => {
    part(root, "drawing").innerHTML = drawing(Number(radios.find((r) => r.checked)!.value));
  };
  for (const r of radios) r.addEventListener("input", draw);
  enable(root);
  draw();
  return {
    apply(state) {
      for (const r of radios) r.checked = r.value === state;
      draw();
    },
  };
});

// Browser side: two sets of radio buttons, and the text's "power,width".

import { define, part } from "#lib/figure.ts";
import { plotHtml, totalHtml } from "./render.ts";

define("line-capacity", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>("input")];
  let power = 1, width = 1;

  const draw = () => {
    for (const r of radios) r.checked = Number(r.value) === (r.name === "lc-power" ? power : width);
    part(root, "plot").innerHTML = plotHtml(power, width);
    part(root, "total").innerHTML = totalHtml(power, width);
  };
  root.addEventListener("change", (event) => {
    const r = event.target as HTMLInputElement;
    if (r.name === "lc-power") power = Number(r.value);
    else width = Number(r.value);
    draw();
  });
  return {
    apply(state) {
      [power, width] = state.split(",").map(Number);
      draw();
    },
  };
});

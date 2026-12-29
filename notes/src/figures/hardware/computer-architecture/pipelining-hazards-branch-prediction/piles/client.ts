import { define, part } from "#lib/figure.ts";
import { draw, readout } from "./render.ts";

define("bp-piles", (root) => {
  root.querySelector("fieldset")!.disabled = false;
  const radios = [...root.querySelectorAll<HTMLInputElement>("input")];
  const show = (h: number) => {
    radios[h].checked = true;
    part(root, "chart").innerHTML = draw(h);
    part(root, "readout").innerHTML = readout(h);
  };
  root.addEventListener("change", (event) => show(Number((event.target as HTMLInputElement).value)));
  return { apply: (h) => show(Number(h)) };
});

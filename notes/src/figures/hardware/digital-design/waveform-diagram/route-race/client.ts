import { define, enable, part } from "#lib/figure.ts";
import { drawing, MAX, said } from "./render.ts";

define("route-race", (root) => {
  const input = part<HTMLInputElement>(root, "delay");
  const put = (d: number) => {
    input.value = String(d);
    input.setAttribute("aria-valuetext", said(d));
    part<HTMLOutputElement>(root, "ns").value = `${d} ns`;
    part(root, "drawing").innerHTML = drawing(d);
  };
  enable(root);
  input.addEventListener("input", () => put(Number(input.value)));
  // A browser may bring back an old position of the slider.
  put(Number(input.value));
  return { apply: (state) => put(Math.min(MAX, Math.max(1, Number(state)))) };
});

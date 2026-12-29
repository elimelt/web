import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { drawing, words } from "./render.ts";

define("clocks-fast", (root) => {
  const input = part<HTMLInputElement>(root, "error");
  const draw = eachFrame(() => {
    const e = Number(input.value);
    part(root, "drawing").innerHTML = drawing(e);
    part(root, "words").textContent = words(e);
    input.setAttribute("aria-valuetext", words(e));
  });
  input.addEventListener("input", draw);
  enable(root);
  return {
    apply(state) {
      input.value = state;
      draw();
    },
  };
});

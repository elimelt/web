import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { drawing, say } from "./render.ts";

define("clocks-offset", (root) => {
  const input = part<HTMLInputElement>(root, "ahead");
  const draw = eachFrame(() => {
    part(root, "drawing").innerHTML = drawing(Number(input.value));
    part(root, "say").textContent = say(Number(input.value));
    input.setAttribute("aria-valuetext", say(Number(input.value)));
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

import { define, enable, part } from "#lib/figure.ts";
import { result } from "./render.ts";

define("rt-check-set", (root) => {
  const input = part<HTMLTextAreaElement>(root, "set");
  const draw = () => {
    part(root, "out").innerHTML = result(input.value);
  };
  input.addEventListener("input", draw);
  enable(root);
  draw();
  return {
    apply(state) {
      input.value = state.replace(/,\s*/g, "\n");
      draw();
    },
  };
});

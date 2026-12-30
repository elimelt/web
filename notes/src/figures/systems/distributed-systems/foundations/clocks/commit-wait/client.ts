import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { drawing, say } from "./render.ts";

define("clocks-commit-wait", (root) => {
  const input = part<HTMLInputElement>(root, "wait");
  const draw = eachFrame(() => {
    const w = Number(input.value);
    part(root, "drawing").innerHTML = drawing(w);
    root.querySelector("output")!.textContent = `${w} ms`;
    part(root, "say").textContent = say(w);
    input.setAttribute("aria-valuetext", `${w} ms`);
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

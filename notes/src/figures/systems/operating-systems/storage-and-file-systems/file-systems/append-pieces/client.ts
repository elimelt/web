import { define, enable, part } from "#lib/figure.ts";
import { resultHtml } from "./render.ts";

define("append-pieces", (root) => {
  const ticks = [...root.querySelectorAll<HTMLInputElement>("input")];
  const draw = () => {
    part(root, "result").innerHTML = resultHtml(ticks.map((t) => t.checked));
  };
  enable(root);
  root.addEventListener("change", draw);
  draw();
  return {
    // "11000": which of the five landed, in the order they are listed
    apply(state) {
      ticks.forEach((t, i) => (t.checked = state[i] === "1"));
      draw();
    },
  };
});

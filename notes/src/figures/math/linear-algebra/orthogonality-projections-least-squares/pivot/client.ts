// Browser side: the slider under the plot moves the pivot.
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { short } from "../draw.ts";
import { lineHtml, planeHtml, sayHtml } from "./render.ts";

define("lsq-pivot", (root) => {
  const pivot = part<HTMLInputElement>(root, "pivot");
  const draw = () => {
    const p = pivot.valueAsNumber;
    pivot.setAttribute("aria-valuetext", `t = ${short(p)}`);
    part(root, "line").innerHTML = lineHtml(p);
    part(root, "plane").innerHTML = planeHtml(p);
    part(root, "say").innerHTML = sayHtml(p);
  };
  pivot.addEventListener("input", eachFrame(draw));
  enable(root);
  draw();
  return {
    /** Puts the pivot at this t. */
    apply(state) {
      pivot.value = state;
      draw();
    },
  };
});

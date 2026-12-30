// Browser side: the slider sets the number at which D's bytes begin.
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { ABCD } from "../link/cases.ts";
import { bytes, leanHtml, spoken, wireHtml } from "../link/render.ts";
import { CLOCK, FLUID, run, TOTAL } from "./model.ts";
import { numbersHtml, sayHtml } from "./render.ts";

define("fluid-latecomer", (root) => {
  const from = part<HTMLInputElement>(root, "from");
  const draw = () => {
    const r = run(from.valueAsNumber);
    part(root, "lean").innerHTML = leanHtml(ABCD, FLUID, r.out, TOTAL);
    part(root, "wire").innerHTML = wireHtml(ABCD, FLUID, r.out, TOTAL);
    part(root, "wire").setAttribute("aria-label", spoken(ABCD, r.out));
    part(root, "numbers").innerHTML = numbersHtml(r);
    part(root, "say").innerHTML = sayHtml(r);
    part(root, "start").textContent = bytes(r.start);
  };
  enable(root);
  from.addEventListener("input", eachFrame(draw));
  draw();
  return {
    /** A number, or "clock" for what the fluid link has given each flow. */
    apply(state) {
      from.value = String(state === "clock" ? CLOCK : Number(state));
      draw();
    },
  };
});

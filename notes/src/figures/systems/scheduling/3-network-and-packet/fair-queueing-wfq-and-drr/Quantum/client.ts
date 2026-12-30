// Browser side: the quantum, and whether a new flow skips the circle.
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SMALL } from "../link/cases.ts";
import { bytes, leanHtml, spoken, wireHtml } from "../link/render.ts";
import { FLUID, QUANTA, run, TOTAL } from "./model.ts";
import { sayHtml, turnsHtml } from "./render.ts";

define("fluid-quantum", (root) => {
  const quantum = part<HTMLInputElement>(root, "quantum");
  const first = part<HTMLInputElement>(root, "first");
  const draw = () => {
    const r = run(QUANTA[quantum.valueAsNumber] ?? 1000, first.checked);
    part(root, "lean").innerHTML = leanHtml(SMALL, FLUID, r.out, TOTAL, "D");
    part(root, "wire").innerHTML = wireHtml(SMALL, FLUID, r.out, TOTAL, "D");
    part(root, "wire").setAttribute("aria-label", spoken(SMALL, r.out));
    part(root, "turns").innerHTML = turnsHtml(r);
    part(root, "say").innerHTML = sayHtml(r);
    part(root, "size").textContent = bytes(r.quantum);
    quantum.setAttribute("aria-valuetext", `${bytes(r.quantum)} bytes`);
  };
  enable(root);
  quantum.addEventListener("input", eachFrame(draw));
  first.addEventListener("change", draw);
  draw();
  return {
    /** A quantum in bytes, with "new" after it if new flows go first. */
    apply(state) {
      const [size, flag] = state.split(" ");
      quantum.value = String(Math.max(0, QUANTA.indexOf(Number(size))));
      first.checked = flag === "new";
      draw();
    },
  };
});

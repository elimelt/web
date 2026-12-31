import { define, enable, part } from "#lib/figure.ts";
import { find, typeAt } from "./model.ts";
import { callAt, drawing, label, say, value } from "./render.ts";

define("cfi-call-types", (root) => {
  const svg = part(root, "drawing") as unknown as SVGSVGElement;
  const pick = part<HTMLInputElement>(root, "type");
  const draw = () => {
    const at = Number(pick.value);
    svg.innerHTML = drawing(at);
    svg.setAttribute("aria-label", label(at));
    pick.setAttribute("aria-valuetext", value(at));
    part(root, "say").innerHTML = say(at);
  };
  pick.addEventListener("input", draw);
  svg.addEventListener("click", (e) => {
    const box = svg.getBoundingClientRect();
    pick.value = String(typeAt(callAt(((e.clientX - box.left) / box.width) * svg.viewBox.baseVal.width)));
    draw();
  });
  enable(root);
  return {
    /** The C name of a function type, such as "void (client *)", or its hash. */
    apply(state) {
      const at = find(state);
      if (at < 0) return;
      pick.value = String(at);
      draw();
    },
    target: () => svg,
  };
});

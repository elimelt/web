import { define, eachFrame, enable, part } from "#lib/figure.ts";
import type { States } from "./model.ts";
import { barsHtml, listedHtml, sayHtml, tallHtml } from "./render.ts";
import states from "./states.json" with { type: "json" };

define("heavy-floor-line", (root) => {
  const s = states as States;
  const size = part<HTMLInputElement>(root, "size");
  const draw = () => {
    const m = Number(size.value);
    part(root, "bars").innerHTML = barsHtml(s, m);
    part(root, "tall").textContent = tallHtml(s, m);
    part(root, "listed").innerHTML = listedHtml(s, m);
    part(root, "name").textContent = `${m} counters`;
    part(root, "say").innerHTML = sayHtml(s, m);
    size.setAttribute("aria-valuetext", `${m} counters`);
  };
  size.addEventListener("input", eachFrame(draw));
  enable(root);
  return {
    apply(state) {
      size.value = state;
      draw();
    },
  };
});

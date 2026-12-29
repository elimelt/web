import { define, enable, part } from "#lib/figure.ts";
import { RULES, mix, parse, third } from "./model.ts";
import { linesSvg, sumHtml, verdictHtml } from "./render.ts";

define("lp-ceiling", (root) => {
  const sliders = RULES.map((_, i) => part<HTMLInputElement>(root, `m${i}`));
  const draw = () => {
    const thirds = sliders.map((s) => Number(s.value));
    const m = mix(thirds);
    thirds.forEach((n, i) => {
      part(root, `v${i}`).textContent = third(n);
      sliders[i].setAttribute("aria-valuetext", third(n));
    });
    part(root, "sum").innerHTML = sumHtml(m);
    part(root, "verdict").innerHTML = verdictHtml(m);
    part(root, "lines").innerHTML = linesSvg(m);
  };
  enable(root);
  for (const s of sliders) s.addEventListener("input", draw);
  draw();
  return {
    /** One multiplier for each rule: "4/3 1/3 0". */
    apply(state) {
      parse(state).forEach((n, i) => (sliders[i].value = `${n}`));
      draw();
    },
  };
});

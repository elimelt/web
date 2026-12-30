// Browser side: how many networks, whether they follow the rule, which delays.

import { define, enable, part } from "#lib/figure.ts";
import { hunt } from "./model.ts";
import { RUNS, START, rowsHtml, scoreHtml } from "./render.ts";

define("bgp-ghosts", (root) => {
  const others = part<HTMLInputElement>(root, "others");
  const rule = part<HTMLInputElement>(root, "rule");
  let seed = START.seed;
  const draw = () => {
    const h = hunt(Number(others.value), rule.checked, seed);
    part(root, "rows").innerHTML = rowsHtml(h);
    part(root, "score").innerHTML = scoreHtml(h, seed);
    part(root, "count").textContent = others.value;
  };
  others.addEventListener("input", draw);
  rule.addEventListener("change", draw);
  part(root, "again").addEventListener("click", () => {
    seed = (seed % RUNS) + 1;
    draw();
  });
  enable(root);
  draw();
  return {
    /** "4", or "4 rule", with the first run's delays. */
    apply(state) {
      const [n, r] = state.split(" ");
      others.value = n;
      rule.checked = r === "rule";
      seed = START.seed;
      draw();
    },
  };
});

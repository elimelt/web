import { define, enable, part } from "#lib/figure.ts";
import { sql } from "./model.ts";
import { chainsHtml, label } from "./render.ts";

define("dm-path-joins", (root) => {
  const up = part<HTMLInputElement>(root, "up");
  const draw = () => {
    const n = Number(up.value);
    part(root, "chains").innerHTML = chainsHtml(n);
    part(root, "label").textContent = label(n);
    part(root, "sql").textContent = sql(n);
  };
  enable(root);
  up.addEventListener("input", draw);
  return {
    apply(to) {
      up.value = to;
      draw();
    },
  };
});

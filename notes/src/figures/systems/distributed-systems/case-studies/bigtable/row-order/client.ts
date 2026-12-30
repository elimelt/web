// Browser side: the typed domain's pages are marked in both orders.

import { define, enable, part } from "#lib/figure.ts";
import { look } from "./model.ts";
import { answer, stripsHtml } from "./render.ts";

define("bigtable-order", (root) => {
  const input = part<HTMLInputElement>(root, "domain");
  const draw = () => {
    const o = look(input.value);
    part(root, "strips").innerHTML = stripsHtml(o);
    part(root, "answer").textContent = answer(o);
  };
  enable(root);
  draw();
  input.addEventListener("input", draw);
  return {
    apply(state) {
      input.value = state;
      draw();
    },
  };
});

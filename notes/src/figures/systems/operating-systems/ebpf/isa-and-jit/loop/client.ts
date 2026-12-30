// Browser side: a slider sets the size of the loop's body.

import { define, enable, part } from "#lib/figure.ts";
import { barsHtml } from "./render.ts";

define("bpf-loop-jump", (root) => {
  const body = part<HTMLInputElement>(root, "body");
  const draw = () => {
    part(root, "bars").innerHTML = barsHtml(Number(body.value));
    part(root, "value").textContent = body.value;
  };
  enable(root);
  draw();
  body.addEventListener("input", draw);
  return {
    apply(state) {
      body.value = state;
      draw();
    },
  };
});

// Browser side: each box keeps or drops one record of the reply.

import { define, enable, part } from "#lib/figure.ts";
import { laterHtml, verdictHtml } from "./render.ts";

define("dns-belief", (root) => {
  const boxes = [...root.querySelectorAll<HTMLInputElement>('input[name="keep"]')];
  const draw = () => {
    const keep = boxes.map((b) => b.checked);
    part(root, "later").innerHTML = laterHtml(keep);
    part(root, "verdict").textContent = verdictHtml(keep);
  };
  root.addEventListener("change", draw);
  enable(root);
  draw();
  return {
    /** One x or . per record. */
    apply(state) {
      boxes.forEach((b, i) => (b.checked = state[i] === "x"));
      draw();
    },
  };
});

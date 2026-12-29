// Browser side: two handles, and the four postings lists are scored again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { resultHtml } from "./render.ts";

define("long-abstracts", (root) => {
  const k1 = part<HTMLInputElement>(root, "k1");
  const b = part<HTMLInputElement>(root, "b");
  const draw = eachFrame(() => {
    const r = resultHtml(Number(k1.value), Number(b.value));
    part(root, "place").innerHTML = r.place;
    part(root, "rows").innerHTML = r.rows;
    part<HTMLOutputElement>(root, "k1-out").value = Number(k1.value).toFixed(1);
    part<HTMLOutputElement>(root, "b-out").value = Number(b.value).toFixed(2);
  });
  enable(root);
  draw();
  k1.addEventListener("input", draw);
  b.addEventListener("input", draw);
  return {
    apply(state) {
      [k1.value, b.value] = state.split(",");
      draw();
    },
  };
});

// Browser side: a typed number is stored again in every format.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { read } from "./model.ts";
import { rowsHtml } from "./render.ts";

define("floating-point-formats", (root) => {
  const number = part<HTMLInputElement>(root, "number");
  const draw = eachFrame(() => {
    const good = !!read(number.value);
    root.classList.toggle("ff-stale", !good);
    number.setAttribute("aria-invalid", String(!good));
    part(root, "problem").textContent = good ? "" : "Type a decimal, for example 0.1 or 1e-8.";
    if (good) part(root, "rows").innerHTML = rowsHtml(number.value);
  });
  enable(root);
  number.addEventListener("input", draw);
  draw();
  return {
    apply(state) {
      number.value = state;
      draw();
    },
  };
});

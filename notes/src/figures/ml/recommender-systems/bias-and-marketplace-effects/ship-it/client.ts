// Browser side: draw another log, or one at another rate or length.

import { define, enable, part } from "#lib/figure.ts";
import { FIRST, round } from "./model.ts";
import { boardHtml } from "./render.ts";

define("ship-it", (root) => {
  const eps = part<HTMLSelectElement>(root, "eps");
  const rows = part<HTMLSelectElement>(root, "rows");
  let seed = FIRST;

  const next = () => {
    seed++;
    part(root, "board").innerHTML = boardHtml(round(seed, Number(eps.value), Number(rows.value)));
  };

  eps.disabled = rows.disabled = false;
  enable(root);
  part(root, "next").addEventListener("click", next);
  eps.addEventListener("change", next);
  rows.addEventListener("change", next);
  return {
    /** "0.01 5000": a new log at that rate and length. */
    apply(state) {
      [eps.value, rows.value] = state.split(" ");
      next();
    },
  };
});

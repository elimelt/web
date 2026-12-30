// Browser side: new sums from the same laws.

import { define, enable, part } from "#lib/figure.ts";
import { draws } from "./model.ts";
import { SEED, percent, width } from "./render.ts";

define("pb-clt-largest", (root) => {
  let seed = SEED;
  enable(root);
  part(root, "again").addEventListener("click", () => {
    draws(++seed).forEach((sums, l) =>
      sums.forEach(([one, nine], i) => {
        part(root, `one-${l}-${i}`).style.width = width(one);
        part(root, `nine-${l}-${i}`).style.width = width(nine);
        part(root, `text-${l}-${i}`).textContent = percent(one);
      }),
    );
  });
  return {};
});

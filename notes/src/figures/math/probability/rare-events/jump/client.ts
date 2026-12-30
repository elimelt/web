// Browser side: the button draws other days.

import { define, enable, part } from "#lib/figure.ts";
import { START, rows } from "./render.ts";

define("pb-rare-jump", (root) => {
  let round = START;
  enable(root);
  part(root, "again").addEventListener("click", () => {
    round++;
    part(root, "exponential").innerHTML = rows("exponential", round);
    part(root, "heavy").innerHTML = rows("heavy", round);
  });
  return {};
});

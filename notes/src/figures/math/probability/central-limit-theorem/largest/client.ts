// Browser side: new sums from the same laws, with as many draws as the button says.

import { define, enable, part } from "#lib/figure.ts";
import { draws } from "./model.ts";
import { SEED, percent, width } from "./render.ts";

define("pb-clt-largest", (root) => {
  let seed = SEED;
  enable(root);
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-count]")];
  for (const b of buttons)
    b.addEventListener("click", () => {
      for (const o of buttons) o.setAttribute("aria-pressed", `${o === b}`);
      draws(++seed, Number(b.dataset.count)).forEach((sums, l) =>
        sums.forEach(([one, nine], i) => {
          part(root, `one-${l}-${i}`).style.width = width(one);
          part(root, `nine-${l}-${i}`).style.width = width(nine);
          part(root, `text-${l}-${i}`).textContent = percent(one);
        }),
      );
    });
  return {};
});

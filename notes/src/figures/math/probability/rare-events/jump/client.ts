// Browser side: the button draws other days, and the choice stops every job of the days shown at a time limit.

import { define, enable, part } from "#lib/figure.ts";
import type { Law } from "./model.ts";
import { START, odds, rows } from "./render.ts";

define("pb-rare-jump", (root) => {
  let round = START;
  const choices = [...root.querySelectorAll<HTMLInputElement>('input[name="cap"]')];
  const draw = () => {
    const cap = Number(choices.find((c) => c.checked)?.value ?? 0);
    for (const law of ["exponential", "heavy"] satisfies Law[]) {
      part(root, law).innerHTML = rows(law, round, cap);
      part(root, `${law}-odds`).textContent = odds(law, cap);
    }
  };
  enable(root);
  // A reload can bring back another choice than the drawn one.
  choices[0].checked = true;
  for (const c of choices) c.addEventListener("change", draw);
  part(root, "again").addEventListener("click", () => {
    round++;
    draw();
  });
  return {
    /** A time limit in minutes, 0 for none. */
    apply(state) {
      for (const c of choices) c.checked = c.value === state;
      draw();
    },
  };
});

// Browser side: a click destroys one thing of a pair and says what follows.

import { define, enable, part } from "#lib/figure.ts";
import { PAIRS } from "./model.ts";
import { outcome } from "./render.ts";

define("lose-one", (root) => {
  const lost: (number | null)[] = PAIRS.map(() => null);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[data-pair]");
    if (!b) return;
    const pair = Number(b.dataset.pair);
    const thing = Number(b.dataset.thing);
    lost[pair] = lost[pair] === thing ? null : thing;
    for (const other of root.querySelectorAll<HTMLElement>(`[data-pair="${pair}"]`)) other.setAttribute("aria-pressed", String(Number(other.dataset.thing) === lost[pair]));
    part(root, PAIRS[pair].id).innerHTML = outcome(pair, lost[pair]);
  });
  enable(root);
  return {};
});

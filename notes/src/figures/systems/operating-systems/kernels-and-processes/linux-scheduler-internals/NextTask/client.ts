import { define, part } from "#lib/figure.ts";
import { PICKS } from "./model.ts";
import { givenHtml, rowsHtml, sayHtml } from "./render.ts";

define("eevdf-next-task", (root) => {
  const previous = part<HTMLButtonElement>(root, "previous");
  const next = part<HTMLButtonElement>(root, "next");
  let k = 0;

  const go = (to: number) => {
    k = Math.min(PICKS.length - 1, Math.max(0, to));
    part(root, "rows").innerHTML = rowsHtml(PICKS[k]);
    part(root, "given").innerHTML = givenHtml(k);
    part(root, "say").innerHTML = sayHtml(k);
    previous.disabled = k === 0;
    next.disabled = k === PICKS.length - 1;
  };
  previous.addEventListener("click", () => go(k - 1));
  next.addEventListener("click", () => go(k + 1));
  go(0);
  return {
    /** "5" shows the fifth choice. */
    apply: (state) => go(parseInt(state) - 1),
  };
});

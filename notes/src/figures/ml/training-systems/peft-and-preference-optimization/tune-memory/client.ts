// Browser side: three switches redraw the copies the training run keeps.

import { define, enable, part } from "#lib/figure.ts";
import { parse, type Setup } from "./model.ts";
import { copiesHtml, totalHtml } from "./render.ts";

define("tune-memory", (root) => {
  const names = ["dpo", "four", "adapters"] as const;
  const boxes = names.map((n) => part<HTMLInputElement>(root, n));
  const draw = () => {
    const s = Object.fromEntries(names.map((n, i) => [n, boxes[i].checked])) as unknown as Setup;
    part(root, "copies").innerHTML = copiesHtml(s);
    part(root, "total").innerHTML = totalHtml(s);
  };
  enable(root);
  // A browser may restore ticked boxes when the page is reloaded.
  draw();
  root.addEventListener("change", draw);
  return {
    /** "ppo", "dpo adapters", "ppo adapters 4bit", ... */
    apply(state) {
      const s = parse(state);
      names.forEach((n, i) => (boxes[i].checked = s[n]));
      draw();
    },
  };
});

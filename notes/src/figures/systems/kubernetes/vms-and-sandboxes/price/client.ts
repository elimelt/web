// Browser side: a phrase in the text marks the row it is about.

import { define, part } from "#lib/figure.ts";

define("sandbox-price", (root) => {
  let lit: HTMLElement | null = null;
  return {
    apply(state) {
      lit?.classList.remove("sp-lit");
      lit = part(root, "rows").querySelector<HTMLElement>(`[data-op="${state}"]`);
      lit?.classList.add("sp-lit");
    },
    target: () => lit,
  };
});

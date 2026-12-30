// Browser side: a link in the text marks the program it is about.

import { define } from "#lib/figure.ts";

define("five-programs", (root) => {
  let shown: HTMLElement | null = null;
  return {
    apply(name) {
      shown?.removeAttribute("data-on");
      shown = root.querySelector<HTMLElement>(`[data-program="${name}"]`);
      shown?.setAttribute("data-on", "");
    },
    target: () => shown,
  };
});

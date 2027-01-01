// Browser side: a link in the text marks the row it speaks of.

import { define } from "#lib/figure.ts";

define("twelve-instructions", (root) => {
  const rows = [...root.querySelectorAll<HTMLElement>("[data-case]")];
  let last: HTMLElement | undefined;
  return {
    apply(id) {
      last?.classList.remove("tw-lit");
      last = rows.find((r) => r.dataset.case === id);
      last?.classList.add("tw-lit");
    },
    target: () => last ?? null,
  };
});

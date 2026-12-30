// Browser side: every keystroke is a read of the table.

import { define, enable, part } from "#lib/figure.ts";
import { bodyHtml, start } from "./render.ts";

define("bigtable-read", (root) => {
  const input = part<HTMLInputElement>(root, "address");
  const filters = part<HTMLInputElement>(root, "filters");
  const body = part(root, "body");
  const s = start();
  const draw = () => {
    s.typed = input.value;
    s.filters = filters.checked;
    body.innerHTML = bodyHtml(s);
  };
  enable(root);
  draw();
  input.addEventListener("input", () => {
    s.open = -1;
    draw();
  });
  filters.addEventListener("change", draw);
  body.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-file]");
    if (!b) return;
    s.open = Number(b.dataset.file);
    draw();
    body.querySelector<HTMLElement>(`[data-file="${s.open}"]`)?.focus();
  });
  return {
    /** An address, with " all" after it to read without filters. */
    apply(state) {
      const [typed, all] = state.split(" ");
      if (typed) input.value = typed;
      filters.checked = all !== "all";
      s.open = -1;
      draw();
    },
    /** From its top, the figure shows the address, the filters and all the files. */
    target: () => input.parentElement,
  };
});

// Browser side: an answer shows the verdict on its sentence.

import { define, enable } from "#lib/figure.ts";

define("missing-link-or-not", (root) => {
  enable(root);
  root.classList.add("ln-live");
  root.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("[data-answer]");
    if (!button) return;
    const item = button.closest<HTMLElement>("[data-case]")!;
    item.dataset.answered = "";
    for (const b of item.querySelectorAll("[data-answer]")) b.setAttribute("aria-pressed", String(b === button));
  });
  return {};
});

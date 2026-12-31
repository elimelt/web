// Browser side: shows the panel of the chosen statistic.

import { define, enable } from "#lib/figure.ts";

define("pb-boot-clusters", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-show]")];
  const panels = [...root.querySelectorAll<HTMLElement>("[data-panel]")];
  const apply = (state: string) => {
    for (const b of buttons) b.setAttribute("aria-pressed", `${b.dataset.show === state}`);
    for (const p of panels) p.hidden = p.dataset.panel !== state;
  };
  for (const b of buttons) b.addEventListener("click", () => apply(b.dataset.show!));
  enable(root);
  return { apply };
});

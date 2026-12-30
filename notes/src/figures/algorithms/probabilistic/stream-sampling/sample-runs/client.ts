// Browser side: which records are asked about, and how many are kept.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { type Size, type Subset, dotsPath, rangeHtml } from "./render.ts";

define("sample-runs", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>("input")];
  if (!radios.length) return {};
  const chosen = (name: string) => radios.find((r) => r.name === name && r.checked)!.value;
  const show = eachFrame(() => {
    for (const ticket of ["plain", "weighted"] as const) {
      const state = [chosen("k") as Size, chosen("subset") as Subset, ticket] as const;
      const dots = part(root, `dots-${ticket}`);
      dots.setAttribute("d", dotsPath(...state));
      const range = part(root, `range-${ticket}`);
      range.innerHTML = rangeHtml(...state);
      dots.parentElement!.setAttribute("aria-label", `200 estimates. ${range.textContent}`);
    }
  });
  enable(root);
  for (const r of radios) r.addEventListener("change", show);
  return {
    /** What is asked about and how many are kept, such as "one 100". */
    apply(state) {
      const wanted = state.split(" ");
      for (const r of radios) r.checked = wanted.includes(r.value);
      show();
    },
  };
});

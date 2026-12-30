// Browser side: highlights the lower bound or the runs of one program.

import { define, enable } from "#lib/figure.ts";

define("rows-time", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="series"]')];
  const draw = () => {
    root.dataset.only = radios.find((r) => r.checked)!.value;
  };
  enable(root);
  draw();
  for (const r of radios) r.addEventListener("change", draw);
  return {
    /** "floor", "hand", "numpy" or "all". */
    apply(series) {
      for (const r of radios) r.checked = r.value === series;
      draw();
    },
    target: () => [...root.querySelectorAll("svg")].find((s) => s.getClientRects().length) ?? null,
  };
});

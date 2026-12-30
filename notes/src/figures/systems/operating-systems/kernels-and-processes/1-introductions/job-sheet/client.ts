// Browser side: a slider changes a job's length and every rule runs again.

import { define, enable, part } from "#lib/figure.ts";
import { NAMES, parse } from "./model.ts";
import { START, rowsHtml } from "./render.ts";

define("job-sheet", (root) => {
  const inputs = NAMES.map((n) => part<HTMLInputElement>(root, `job-${n}`));
  const outs = NAMES.map((n) => part(root, `out-${n}`));

  const show = (lengths: number[]) => {
    lengths.forEach((n, i) => {
      inputs[i].value = String(n);
      outs[i].textContent = String(n);
    });
    part(root, "rows").innerHTML = rowsHtml(lengths);
  };
  for (const input of inputs) input.addEventListener("input", () => show(inputs.map((x) => Number(x.value))));

  // A reload may bring back the sliders where the reader left them.
  enable(root);
  show(START);
  return { apply: (state) => show(parse(state)) };
});

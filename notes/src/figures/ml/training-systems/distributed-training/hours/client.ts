// Browser side of the estimate: five numbers in, days and GPU-hours out.

import { define, enable, part } from "#lib/figure.ts";
import { EXAMPLE, FIELDS, LLAMA, estimate, valid, type Run } from "./model.ts";
import { answerHtml } from "./render.ts";

define("training-estimate", (root) => {
  const input = (key: keyof Run) => part<HTMLInputElement>(root, key);
  const draw = () => {
    const run = Object.fromEntries(FIELDS.map(({ key }) => [key, input(key).valueAsNumber])) as unknown as Run;
    for (const { key, min, max } of FIELDS) input(key).setAttribute("aria-invalid", String(!(run[key] >= min && run[key] <= max)));
    part(root, "answer").innerHTML = answerHtml(valid(run) ? estimate(run) : null);
  };
  const set = (run: Run) => {
    for (const { key } of FIELDS) input(key).value = String(run[key]);
    draw();
  };
  enable(root);
  root.addEventListener("input", draw);
  draw();
  return {
    /** "llama", or "mfu 40" for the example at another MFU. */
    apply(state) {
      set(state === "llama" ? LLAMA : { ...EXAMPLE, mfu: Number(state.split(" ")[1]) });
    },
  };
});

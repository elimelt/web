// Browser side: which keys, which constant, and which end of the product.

import { define, enable, part } from "#lib/figure.ts";
import { fill, type Constant, type End, type State } from "./model.ts";
import { START, cells, spoken, words } from "./render.ts";

define("mul-hash-slots", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const chosen = (name: string) => radios.find((r) => r.name === name && r.checked)!.value;
  const table = part<HTMLElement>(root, "table");

  const draw = () => {
    const t = fill({ step: Number(chosen("step")), constant: chosen("constant") as Constant, end: chosen("end") as End });
    table.innerHTML = cells(t);
    table.setAttribute("aria-label", spoken(t));
    part(root, "status").innerHTML = words(t);
  };
  const set = (state: State) => {
    for (const r of radios) r.checked = r.value === String(state[r.name as keyof State]);
    draw();
  };

  enable(root);
  for (const r of radios) r.addEventListener("change", draw);
  set(START);
  return {
    /** "4096 sparse top": the step, the constant, the end of the product. */
    apply(to) {
      const [step, constant, end] = to.split(" ");
      set({ step: Number(step), constant: constant as Constant, end: end as End });
    },
  };
});

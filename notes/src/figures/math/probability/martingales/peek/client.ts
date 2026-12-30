// Browser side: how often to look.

import { define, enable, part } from "#lib/figure.ts";
import { START } from "./model.ts";
import { view } from "./render.ts";

define("pb-mart-peek", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="every"]')];
  const set = (every: number) => {
    for (const r of radios) r.checked = Number(r.value) === every;
    const v = view(every);
    part(root, "marks").setAttribute("d", v.marks);
    part(root, "looks").setAttribute("d", v.looks);
    part(root, "stopped").textContent = `${v.stopped}`;
    part(root, "chance").textContent = v.chance;
  };
  enable(root);
  for (const r of radios) r.addEventListener("change", () => set(Number(r.value)));
  // A reload can bring back a choice that isn't the drawn one.
  set(START);
  return { apply: (state) => set(Number(state)) };
});

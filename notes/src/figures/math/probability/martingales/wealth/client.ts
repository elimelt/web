// Browser side: the true share of sales that come from A.

import { define, enable, part } from "#lib/figure.ts";
import { START } from "./model.ts";
import { view } from "./render.ts";

define("pb-mart-wealth", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="share"]')];
  const set = (share: number) => {
    for (const r of radios) r.checked = Number(r.value) === share;
    const v = view(share);
    for (const name of ["going", "done", "dots"] as const) part(root, name).setAttribute("d", v[name]);
    for (const name of ["stopped", "reach", "half", "fixed"] as const) part(root, name).textContent = v[name];
  };
  enable(root);
  for (const r of radios) r.addEventListener("change", () => set(Number(r.value)));
  set(START);
  return { apply: (state) => set(Number(state)) };
});

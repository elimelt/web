// Browser side: how many query heads share a key head.

import { define, enable, part } from "#lib/figure.ts";
import { schemeHtml } from "./render.ts";

define("cp-travel", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="sharing"]')];
  const draw = () => {
    const sharing = Number(radios.find((r) => r.checked)!.value);
    part(root, "keys").innerHTML = schemeHtml("keys", sharing);
    part(root, "heads").innerHTML = schemeHtml("heads", sharing);
  };
  enable(root);
  root.addEventListener("input", draw);
  return {
    apply(state) {
      for (const r of radios) r.checked = r.value === state;
      draw();
    },
  };
});

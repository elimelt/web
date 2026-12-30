// Browser side: the line is carried again whenever the place of the damage or
// the set of checks changes.

import { define, enable, part } from "#lib/figure.ts";
import { KINDS, carry, type Kind, type Place } from "./model.ts";
import { outcomeHtml, pathHtml } from "./render.ts";

define("e2e-reach", (root) => {
  const box = (k: Kind) => part<HTMLInputElement>(root, k);
  const places = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

  const draw = () => {
    const place = places.find((r) => r.checked)!.value as Place;
    const kinds = KINDS.filter((k) => box(k).checked);
    const t = carry(place, kinds);
    part(root, "path").innerHTML = pathHtml(t);
    part(root, "out").innerHTML = outcomeHtml(t, place, kinds);
  };

  enable(root);
  draw();
  root.addEventListener("change", draw);
  return {
    /** "gateway cable host": the place of the damage, then the checks. */
    apply(state) {
      const [place, ...kinds] = state.split(" ");
      for (const r of places) r.checked = r.value === place;
      for (const k of KINDS) box(k).checked = kinds.includes(k);
      draw();
    },
  };
});

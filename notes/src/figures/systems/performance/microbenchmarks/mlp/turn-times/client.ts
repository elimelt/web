// Browser side: one slider for the slots, and in the second figure a choice of
// what counts as the length of a miss.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import type { Basis, Pages } from "./model.ts";
import { START, chart, readings, slotWords } from "./render.ts";

define("mlp-turns", (root) => {
  const s = { ...START[root.dataset.pages as Pages] };
  const slider = part<HTMLInputElement>(root, "slots");
  const radios = root.querySelectorAll<HTMLInputElement>("[type=radio]");

  const draw = eachFrame(() => {
    part(root, "wide").innerHTML = chart(s, false);
    part(root, "phone").innerHTML = chart(s, true);
    part(root, "readings").innerHTML = readings(s);
    part(root, "words").innerHTML = slotWords(s.slots);
    slider.value = String(s.slots);
    slider.setAttribute("aria-valuetext", `${s.slots} slots`);
    radios.forEach((r) => (r.checked = r.value === s.basis));
  });

  enable(root);
  slider.addEventListener("input", () => {
    s.slots = Number(slider.value);
    draw();
  });
  radios.forEach((r) =>
    r.addEventListener("change", () => {
      s.basis = r.value as Basis;
      draw();
    }),
  );
  draw();
  return {
    /** "15", or "11 few" to choose the length of a miss as well. */
    apply(what) {
      const [slots, basis] = what.split(" ");
      s.slots = Number(slots);
      if (basis) s.basis = basis as Basis;
      draw();
    },
  };
});

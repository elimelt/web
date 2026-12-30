// Browser side: three sliders for the rates, a box that lets C age.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { NAMES, START, type Setup } from "./model.ts";
import { say, view } from "./render.ts";

define("pb-race", (root) => {
  const sliders = NAMES.map((n) => part<HTMLInputElement>(root, n));
  const ages = part<HTMLInputElement>(root, "ages");

  const draw = () => {
    const setup: Setup = { rates: sliders.map((s) => Number(s.value)) as Setup["rates"], ages: ages.checked };
    const v = view(setup);
    NAMES.forEach((n, i) => {
      part(root, `bars${n}`).setAttribute("d", v.bars[i]);
      part(root, `rate${n}`).textContent = `${setup.rates[i]}`;
      part(root, `wins${n}`).innerHTML = v.wins[i];
      part(root, `length${n}`).textContent = v.lengths[i];
      sliders[i].setAttribute("aria-valuetext", `rate ${setup.rates[i]} a minute, first in ${v.wins[i].replace("&lt;", "under ")}`);
    });
    part(root, "fifths").innerHTML = v.fifths;
    part(root, "say").innerHTML = say(setup);
  };
  const set = ({ rates, ages: old }: Setup) => {
    sliders.forEach((s, i) => (s.value = `${rates[i]}`));
    ages.checked = old;
    draw();
  };

  enable(root);
  for (const el of [...sliders, ages]) el.addEventListener("input", eachFrame(draw));
  // A reload can bring back slider positions that aren't the drawn ones.
  set(START);
  return {
    /** "1 2 3", or "1 2 3 ages". */
    apply(state) {
      const [a, b, c, old] = state.split(" ");
      set({ rates: [Number(a), Number(b), Number(c)], ages: old === "ages" });
    },
  };
});

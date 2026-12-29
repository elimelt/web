// Browser side of the sieve: a slider and a checkbox redraw the curve.

import { define, enable, part } from "#lib/figure.ts";
import { curves, load, share } from "./render.ts";

define("bloom-sieve", (root) => {
  const count = part<HTMLInputElement>(root, "count");
  const twice = part<HTMLInputElement>(root, "twice");
  const draw = () => {
    const k = Number(count.value);
    part<HTMLOutputElement>(root, "probes").value = `${k}`;
    part<HTMLOutputElement>(root, "ones").value = `${share(k, twice.checked)}%`;
    part(root, "meter").style.width = `${share(k, twice.checked)}%`;
    part(root, "load").textContent = load(twice.checked);
    part(root, "curves").innerHTML = curves(k, twice.checked);
  };
  enable(root);
  draw();
  count.addEventListener("input", draw);
  twice.addEventListener("change", draw);
  return {
    /** "14" is 14 probes with the planned keys, "7 twice" is 7 with double the keys. */
    apply(state) {
      const [k, load] = state.split(" ");
      count.value = k;
      twice.checked = load === "twice";
      draw();
    },
  };
});

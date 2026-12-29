// Browser side: the slider sets the band size, the text may swap the second pair.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { isPair, pair, bandsOf, type PairId } from "./model.ts";
import { START, coinsSvg, curveLabel, curveSvg, heads, two, verdict } from "./render.ts";

define("minhash-rewrap", (root) => {
  const slider = part<HTMLInputElement>(root, "width");
  let low: PairId = START.low;
  const draw = eachFrame(() => {
    const r = Number(slider.value);
    part<HTMLOutputElement>(root, "r").value = String(r);
    part<HTMLOutputElement>(root, "b").value = String(bandsOf(r));
    slider.setAttribute("aria-valuetext", `${r} coins, ${bandsOf(r)} bands`);
    for (const [name, id] of [["high", START.high], ["low", low]] as const) {
      part<HTMLOutputElement>(root, `${name}-J`).value = two(pair(id).J);
      part<HTMLOutputElement>(root, `${name}-heads`).value = String(heads(id));
      const svg = root.querySelector(`svg[data-part="${name}"]`)!;
      svg.innerHTML = coinsSvg(id, r);
      svg.setAttribute("aria-label", verdict(id, r));
      part(root, `${name}-verdict`).textContent = verdict(id, r);
    }
    const curve = root.querySelector('svg[data-part="curve"]')!;
    curve.innerHTML = curveSvg(low, r);
    curve.setAttribute("aria-label", curveLabel(low, r));
  });
  enable(root);
  // A browser may restore the slider of an earlier visit.
  draw();
  slider.addEventListener("input", draw);
  return {
    /** "8" sets the band size; "1202:8" the second pair as well. */
    apply(state) {
      const [r, id] = state.split(":").reverse();
      if (id && isPair(id)) low = id;
      slider.value = r;
      draw();
    },
  };
});

// Browser side: which reader, and how far the dial is turned.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { STEPS, curveSvg, hitAt, listHtml, nextHtml, percent, plotSvg } from "./render.ts";

define("two-tower-dial", (root) => {
  const dial = part<HTMLInputElement>(root, "b");
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-reader]")];
  let reader = 0;
  const draw = eachFrame(() => {
    const k = Number(dial.value);
    part(root, "plot").innerHTML = plotSvg(reader, k);
    part(root, "curve").innerHTML = curveSvg(k);
    part(root, "list").innerHTML = listHtml(reader, k);
    part(root, "next").innerHTML = nextHtml(reader, k);
    part<HTMLOutputElement>(root, "hit").value = percent(hitAt(k));
    part<HTMLOutputElement>(root, "b-now").value = String(STEPS[k]);
    dial.setAttribute("aria-valuetext", String(STEPS[k]));
    buttons.forEach((x, i) => x.setAttribute("aria-pressed", String(i === reader)));
  });
  enable(root);
  draw();
  dial.addEventListener("input", draw);
  buttons.forEach((x, i) =>
    x.addEventListener("click", () => {
      reader = i;
      draw();
    }),
  );
  return {
    /** "1" sets b, "1:2" also picks reader 2. */
    apply(state) {
      const [b, r] = state.split(":");
      if (r !== undefined) reader = Number(r);
      dial.value = String(STEPS.indexOf(Number(b)));
      draw();
    },
  };
});

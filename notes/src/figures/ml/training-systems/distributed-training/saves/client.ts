// Browser side: a slider for the time between saves. Every setting tried
// leaves its dot, so the reader draws the curve.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { COSTS, EVERY, shares, young } from "./model.ts";
import { FAILS, START, curveSvg, dotsHtml, namesHtml, place, sharesHtml, span, stripHtml } from "./render.ts";

define("training-saves", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  const all = part<HTMLButtonElement>(root, "all");
  const radios = [...root.querySelectorAll<HTMLInputElement>('[type="radio"]')];
  let tried: number[] = [START.step];
  let curve = false;

  const draw = eachFrame(() => {
    const cost = Number(radios.find((r) => r.checked)!.value);
    const step = Number(slider.value);
    if (!tried.includes(step)) tried.push(step);
    part<HTMLOutputElement>(root, "every").value = span(EVERY[step]);
    slider.setAttribute("aria-valuetext", span(EVERY[step]));
    part(root, "dots").innerHTML = dotsHtml(tried, step, cost);
    part(root, "curve").innerHTML = curveSvg(cost, curve);
    part(root, "names").innerHTML = namesHtml(cost);
    const mark = part(root, "young");
    const best = young(COSTS[cost]);
    mark.hidden = !curve;
    mark.textContent = `Young: ${best < 10 ? best.toFixed(1) : Math.round(best)} min`;
    mark.style.left = `${(100 * place(best)) / (EVERY.length - 1)}%`;
    all.textContent = curve ? "hide the sum" : "show the sum of the two lines";
    part(root, "shares").innerHTML = sharesHtml(shares(EVERY[step], COSTS[cost], FAILS));
    part(root, "strip").innerHTML = stripHtml(EVERY[step], COSTS[cost]);
  });

  enable(root);
  draw();
  slider.addEventListener("input", draw);
  for (const r of radios) {
    r.addEventListener("change", () => {
      tried = []; // dots of another save time lie on another curve
      draw();
    });
  }
  all.addEventListener("click", () => {
    curve = !curve;
    draw();
  });
  return {
    /** "minutes cost-index curve?", e.g. "19 1 curve". */
    apply(state) {
      const [every, cost, show] = state.split(" ");
      slider.value = String(EVERY.indexOf(Number(every)));
      if (!radios[Number(cost)].checked) tried = [];
      radios[Number(cost)].checked = true;
      curve = show === "curve";
      draw();
    },
  };
});

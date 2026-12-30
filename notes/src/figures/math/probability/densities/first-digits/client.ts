// Browser side: one slider that multiplies every number.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SETS, view, type Data } from "./render.ts";

define("pb-first-digits", (root) => {
  const data = JSON.parse(root.dataset.counts ?? "{}") as Data;
  const slider = part<HTMLInputElement>(root, "step");
  const draw = () => {
    const v = view(data, Number(slider.value));
    part(root, "factor").textContent = v.factor;
    slider.setAttribute("aria-valuetext", `times ${v.factor}`);
    for (const { key } of SETS) {
      const p = v.parts[key];
      part(root, `${key}one`).setAttribute("d", p.one);
      part(root, `${key}rest`).setAttribute("d", p.rest);
      part(root, `${key}bars`).innerHTML = p.bars;
      part(root, `${key}bars`).setAttribute("aria-label", p.say);
    }
  };
  const set = (k: number) => {
    slider.value = `${k}`;
    draw();
  };
  enable(root);
  slider.addEventListener("input", eachFrame(draw));
  set(0);
  return { apply: (state) => set(Number(state)) };
});

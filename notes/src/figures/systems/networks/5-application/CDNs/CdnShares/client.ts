// Browser side: how often the file is wanted, and whether a second row of caches stands behind the first.

import { define, enable, part } from "#lib/figure.ts";
import { count } from "#lib/format.ts";
import { RATES } from "./model.ts";
import { START, columnsHtml } from "./render.ts";

define("cdn-shares", (root) => {
  let { perDay, regional } = START;
  const slider = root.querySelector<HTMLInputElement>('input[type="range"]')!;
  const tick = root.querySelector<HTMLInputElement>('input[type="checkbox"]')!;

  const draw = () => {
    part(root, "columns").innerHTML = columnsHtml(perDay, regional);
    part(root, "rate").textContent = count(perDay);
    slider.value = String(RATES.indexOf(perDay));
    slider.setAttribute("aria-valuetext", `${count(perDay)} times a day`);
    tick.checked = regional;
    part(root, "region-key").hidden = !regional;
  };
  slider.addEventListener("input", () => {
    perDay = RATES[Number(slider.value)];
    draw();
  });
  tick.addEventListener("change", () => {
    regional = tick.checked;
    draw();
  });
  enable(root);
  draw();

  return {
    target: () => part(root, "columns"),
    /** "100 regional" or "100": requests a day, with or without the second row. */
    apply(state) {
      const [rate, second] = state.split(" ");
      if (!RATES.includes(Number(rate))) throw new Error(`no state ${state}`);
      perDay = Number(rate);
      regional = second === "regional";
      draw();
    },
  };
});

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { STEPS, cost, touched, type Keys } from "./model.ts";
import { COLS, asked, dots, readout } from "./render.ts";

define("storage-pages", (root) => {
  const step = part<HTMLInputElement>(root, "step");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const draw = () => {
    const records = STEPS[+step.value];
    const keys = radios.find((r) => r.checked)!.value as Keys;
    const pages = touched(records, keys);
    part(root, "asked").textContent = asked(records);
    step.setAttribute("aria-valuetext", asked(records));
    root.querySelector('[data-part="hit"]')!.setAttribute("d", dots(pages));
    const find = root.querySelector('[data-part="find"]')!;
    // A ring helps to find a handful of dots in the whole table.
    find.toggleAttribute("hidden", pages.length > 2);
    find.setAttribute("cx", String((pages[0] % COLS) + 0.5));
    find.setAttribute("cy", String(Math.floor(pages[0] / COLS) + 0.5));
    part(root, "out").innerHTML = readout(cost(records, pages.length));
  };
  const later = eachFrame(draw);
  step.addEventListener("input", later);
  for (const r of radios) r.addEventListener("change", later);
  enable(root);
  draw();
  return {
    apply(state) {
      const [records, keys] = state.split(" ");
      step.value = String(STEPS.indexOf(+records));
      for (const r of radios) r.checked = r.value === keys;
      draw();
    },
  };
});

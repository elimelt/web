// Browser side: picks one of the recorded replays.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { type Kind, parse } from "./model.ts";
import { chartSvg, gainsHtml, say } from "./render.ts";

define("hint-dial", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="hint-kind"]')];
  const kind = () => radios.find((r) => r.checked)!.value as Kind;
  const draw = eachFrame(() => {
    const state = { kind: kind(), step: Number(slider.value) };
    const words = say(state.step);
    part<HTMLOutputElement>(root, "level").value = words;
    slider.setAttribute("aria-valuetext", words);
    root.querySelector('[data-part="chart"]')!.innerHTML = chartSvg(state);
    part(root, "gains").innerHTML = gainsHtml(state);
  });
  enable(root);
  draw();
  slider.addEventListener("input", draw);
  for (const r of radios) r.addEventListener("change", draw);
  return {
    apply(state) {
      const s = parse(state);
      for (const r of radios) r.checked = r.value === s.kind;
      slider.value = String(s.step);
      draw();
    },
  };
});

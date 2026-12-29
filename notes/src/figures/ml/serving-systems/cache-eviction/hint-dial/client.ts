// Browser side: picks one of the recorded replays.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { type Kind, LEVELS, parse } from "./model.ts";
import { chartSvg, gainsHtml, say } from "./render.ts";

define("hint-dial", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="hint-kind"]')];
  const kind = () => radios.find((r) => r.checked)!.value as Kind;
  const draw = eachFrame(() => {
    const state = { kind: kind(), step: Number(slider.value) };
    const words = say(state.kind, state.step);
    part<HTMLOutputElement>(root, "level").value = words;
    slider.setAttribute("aria-valuetext", words);
    root.querySelector('[data-part="chart"]')!.innerHTML = chartSvg(state);
    part(root, "gains").innerHTML = gainsHtml(state);
  });
  const set = (k: Kind, step: number) => {
    for (const r of radios) r.checked = r.value === k;
    slider.max = String(LEVELS[k].length - 1);
    slider.value = String(step);
    draw();
  };
  enable(root);
  slider.addEventListener("input", draw);
  // The two kinds of error have different scales, so a new kind starts at the exact end.
  for (const r of radios) r.addEventListener("change", () => set(r.value as Kind, 0));
  return {
    apply(state) {
      const s = parse(state);
      set(s.kind, s.step);
    },
  };
});
